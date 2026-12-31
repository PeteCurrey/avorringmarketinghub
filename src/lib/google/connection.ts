import type { SupabaseClient } from "@supabase/supabase-js";
import type { TaskResult } from "@/lib/automations/tasks";
import { getSearch, getVisits, listProperties, listSites, type Choice, type SearchFigures, type VisitFigures } from "@/lib/google/figures";
import { cancelAccess, freshAccess, SCOPE, SignInEnded, type NewSignIn } from "@/lib/google/oauth";
import { seal, unseal } from "@/lib/seal";

/** The sign-in has its own row. The two services it opens keep the rows the database started with. */
const ACCOUNT = "google";
const PARTS = { search: "google_search_console", visits: "google_analytics" } as const;
export type Part = keyof typeof PARTS;
export const isPart = (v: unknown): v is Part => typeof v === "string" && Object.hasOwn(PARTS, v);

const LISTS = { search: listSites, visits: listProperties };

interface PartSettings<F> {
  options?: Choice[];
  chosen?: string;
  figures?: F;
}

export interface PartState<F> {
  /** False when the owner left this box unticked on Google's page. */
  allowed: boolean;
  options: Choice[];
  chosen: string | null;
  figures: F | null;
  updatedAt: string | null;
  problem: string | null;
}

export interface GoogleState {
  connected: boolean;
  /** Was connected, but Google has since ended it. */
  ended: boolean;
  email: string | null;
  search: PartState<SearchFigures>;
  visits: PartState<VisitFigures>;
}

interface IntegrationRow {
  provider_key: string;
  status: string;
  last_sync_at: string | null;
  last_error: string | null;
  config_metadata: Record<string, unknown> | null;
}

async function readRows(db: SupabaseClient): Promise<Map<string, IntegrationRow>> {
  const { data, error } = await db
    .from("marketing_integrations")
    .select("provider_key, status, last_sync_at, last_error, config_metadata")
    .in("provider_key", [ACCOUNT, PARTS.search, PARTS.visits]);
  if (error) throw new Error(`Couldn't read the linked accounts: ${error.message}`);
  return new Map((data as IntegrationRow[]).map((r) => [r.provider_key, r]));
}

async function saveRow(db: SupabaseClient, key: string, values: Record<string, unknown>) {
  const { error } = await db.from("marketing_integrations").update(values).eq("provider_key", key);
  if (error) throw new Error(`The linked account wasn't saved: ${error.message}`);
}

function partState<F>(row: IntegrationRow | undefined): PartState<F> {
  const s = (row?.config_metadata ?? {}) as PartSettings<F>;
  return {
    allowed: Boolean(row) && row!.status !== "not_configured",
    options: s.options ?? [],
    chosen: s.chosen ?? null,
    figures: s.figures ?? null,
    updatedAt: row?.last_sync_at ?? null,
    problem: row?.last_error ?? null,
  };
}

export async function getGoogle(db: SupabaseClient): Promise<GoogleState> {
  const rows = await readRows(db);
  const account = rows.get(ACCOUNT);
  return {
    connected: account?.status === "connected",
    ended: account?.status === "expired",
    email: (account?.config_metadata?.email as string | undefined) ?? null,
    search: partState(rows.get(PARTS.search)),
    visits: partState(rows.get(PARTS.visits)),
  };
}

/** Our own site if it's there, or the only one. Otherwise the owner chooses. */
export function bestChoice(options: Choice[]): string | undefined {
  const ours = options.filter((o) => /avorria\.com/i.test(o.id));
  return (ours.find((o) => o.id.startsWith("sc-domain:")) ?? ours[0] ?? (options.length === 1 ? options[0] : options.find((o) => /avorria performance/i.test(o.name))))?.id;
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong.");

/** Asks Google which sites this account can see. A choice already made is kept if it's still there. */
async function loadOptions(db: SupabaseClient, part: Part, accessToken: string, before: PartSettings<unknown>) {
  try {
    const options = await LISTS[part](accessToken);
    const chosen = options.some((o) => o.id === before.chosen) ? before.chosen : bestChoice(options);
    const figures = chosen === before.chosen ? before.figures : undefined;
    const problem = options.length === 0 ? (part === "search" ? "This Google account has no websites in Search Console." : "This Google account has no Analytics properties.") : null;
    await saveRow(db, PARTS[part], { status: chosen ? "connected" : "configured_untested", last_error: problem, last_verified_at: new Date().toISOString(), config_metadata: { options, chosen, figures } });
  } catch (err) {
    await saveRow(db, PARTS[part], { status: "error", last_error: messageOf(err), config_metadata: before });
  }
}

export async function connectGoogle(db: SupabaseClient, signIn: NewSignIn): Promise<void> {
  const { error } = await db.from("marketing_integrations").upsert(
    {
      provider_key: ACCOUNT,
      display_name: "Google account",
      category: "account",
      status: "connected",
      last_error: null,
      last_verified_at: new Date().toISOString(),
      permissions: signIn.scopes,
      config_metadata: { email: signIn.email, token: seal(signIn.refreshToken) },
    },
    { onConflict: "provider_key" }
  );
  if (error) throw new Error(`The linked account wasn't saved: ${error.message}`);
  const rows = await readRows(db);
  await Promise.all(
    (Object.keys(PARTS) as Part[]).map((part) =>
      signIn.scopes.includes(SCOPE[part])
        ? loadOptions(db, part, signIn.accessToken, (rows.get(PARTS[part])?.config_metadata ?? {}) as PartSettings<unknown>)
        : saveRow(db, PARTS[part], { status: "not_configured", last_error: null, config_metadata: {} })
    )
  );
}

async function openAccount(db: SupabaseClient, rows: Map<string, IntegrationRow>): Promise<string> {
  const account = rows.get(ACCOUNT);
  const sealed = account?.config_metadata?.token;
  if (account?.status !== "connected" || typeof sealed !== "string") throw new Error("Google isn't connected. Connect it in Settings.");
  const token = unseal(sealed);
  try {
    if (!token) throw new SignInEnded();
    return await freshAccess(token);
  } catch (err) {
    if (err instanceof SignInEnded) await saveRow(db, ACCOUNT, { status: "expired", last_error: err.message });
    throw err;
  }
}

/** Looks again for sites and properties, after something was changed at Google's end. */
export async function recheckGoogle(db: SupabaseClient): Promise<void> {
  const rows = await readRows(db);
  const access = await openAccount(db, rows);
  await Promise.all(
    (Object.keys(PARTS) as Part[]).map((part) => {
      const row = rows.get(PARTS[part]);
      return row && row.status !== "not_configured" ? loadOptions(db, part, access, (row.config_metadata ?? {}) as PartSettings<unknown>) : null;
    })
  );
}

export async function choosePart(db: SupabaseClient, part: Part, id: string): Promise<boolean> {
  const settings = ((await readRows(db)).get(PARTS[part])?.config_metadata ?? {}) as PartSettings<unknown>;
  if (!settings.options?.some((o) => o.id === id)) return false;
  // The old site's figures mustn't show under the new one's name.
  await saveRow(db, PARTS[part], { status: "connected", last_error: null, last_sync_at: null, config_metadata: { options: settings.options, chosen: id } });
  return true;
}

export async function disconnectGoogle(db: SupabaseClient): Promise<{ cancelled: boolean }> {
  const sealed = (await readRows(db)).get(ACCOUNT)?.config_metadata?.token;
  const token = typeof sealed === "string" ? unseal(sealed) : null;
  const cancelled = token ? await cancelAccess(token) : false;
  await Promise.all(
    [ACCOUNT, PARTS.search, PARTS.visits].map((k) => saveRow(db, k, { status: "not_configured", last_error: null, last_sync_at: null, permissions: [], config_metadata: {} }))
  );
  return { cancelled };
}

interface Keyword {
  id: string;
  keyword: string;
  geographic_target: string;
  current_ranking: number | null;
}

/** Fills in the position of each keyword on the list that Google has figures for. */
async function updateKeywords(db: SupabaseClient, positions: Map<string, number>, now: Date): Promise<number> {
  const { data, error } = await db.from("marketing_keywords").select("id, keyword, geographic_target, current_ranking").is("archived_at", null);
  if (error) throw new Error(error.message);
  const found = (data as Keyword[]).flatMap((k) => {
    const position = Math.round(positions.get(k.keyword.trim().toLowerCase()) ?? 0);
    return position > 0 ? [{ ...k, position }] : [];
  });
  if (found.length === 0) return 0;
  const at = now.toISOString();
  // Two saves, because rows saved together must all set the same columns.
  const groups = [found.filter((k) => k.position !== k.current_ranking), found.filter((k) => k.position === k.current_ranking)];
  const saves = groups.map((group, i) =>
    group.length === 0
      ? null
      : db.from("marketing_keywords").upsert(
          group.map((k) => ({
            id: k.id,
            keyword: k.keyword,
            geographic_target: k.geographic_target,
            current_ranking: k.position,
            ...(i === 0 ? { previous_ranking: k.current_ranking } : {}),
            source_provider: "google_search_console",
            last_checked_at: at,
          })),
          { onConflict: "id" }
        )
  );
  const history = db
    .from("marketing_keyword_snapshots")
    .insert(found.map((k) => ({ keyword_id: k.id, ranking_position: k.position, source_provider: "google_search_console", recorded_at: at })));
  for (const saved of await Promise.all([...saves, history])) if (saved?.error) throw new Error(saved.error.message);
  return found.length;
}

/** The daily job: brings in both sets of figures. One failing doesn't stop the other. */
export async function collectGoogle(db: SupabaseClient, _cursor: string | null, now: Date): Promise<TaskResult> {
  const rows = await readRows(db);
  const access = await openAccount(db, rows);
  const did: string[] = [];
  const problems: string[] = [];

  const collect = async <F>(part: Part, name: string, get: (chosen: string) => Promise<{ figures: F; said: string }>) => {
    const settings = (rows.get(PARTS[part])?.config_metadata ?? {}) as PartSettings<F>;
    if (!settings.chosen) return;
    try {
      const { figures, said } = await get(settings.chosen);
      await saveRow(db, PARTS[part], { status: "connected", last_error: null, last_sync_at: now.toISOString(), config_metadata: { ...settings, figures } });
      did.push(said);
    } catch (err) {
      problems.push(`${name}: ${messageOf(err)}`);
      await saveRow(db, PARTS[part], { status: "error", last_error: messageOf(err) });
    }
  };
  await Promise.all([
    collect<SearchFigures>("search", "Search Console", async (site) => {
      const { figures, positions } = await getSearch(access, site, now);
      const keywords = await updateKeywords(db, positions, now);
      return { figures, said: `Search Console is up to date${keywords > 0 ? `, with ${keywords} of your keywords` : ""}.` };
    }),
    collect<VisitFigures>("visits", "Analytics", async (property) => ({ figures: await getVisits(access, property, now), said: "Google Analytics is up to date." })),
  ]);
  if (did.length + problems.length === 0) return { done: 0, message: "Choose your website under Linked accounts first.", problems: [], cursor: null };
  return { done: did.length, message: did.sort().join(" "), problems, cursor: null };
}
