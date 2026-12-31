import crypto from "crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isLocalDemoMode, isSupabaseAdminConfigured } from "@/lib/supabase/env";

export const MARKETING_COOKIE = "avorria_marketing_owner";
const SESSION_HOURS = 12;

export interface StaffRecord {
  name: string;
  email: string;
  role: "owner" | "manager" | "technician";
  active: boolean;
  passwordHash?: string;
  sessionVersion: number;
  failedLogins?: number;
  lockedUntil?: string;
  lastLoginAt?: string;
}

export interface OwnerSession {
  id: string;
  name: string;
  email: string;
  role: "owner";
}

function getMarketingSecret(): string {
  const secret = process.env.MARKETING_AUTH_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (isLocalDemoMode()) return "avorria-marketing-local-dev-only-secret";
  throw new Error("MARKETING_AUTH_SECRET must be set on hosted deployments.");
}

function canReadSessions(): boolean {
  return Boolean((process.env.MARKETING_AUTH_SECRET && process.env.MARKETING_AUTH_SECRET.length >= 16) || isLocalDemoMode());
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  return crypto.timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
}

function signBody(body: string): string {
  return crypto.createHmac("sha256", getMarketingSecret()).update(`marketing-owner:${body}`).digest("base64url");
}

export function createOwnerToken(id: string, version: number): string {
  const body = Buffer.from(JSON.stringify({ id, v: version, exp: Date.now() + SESSION_HOURS * 3_600_000 })).toString("base64url");
  return `${body}.${signBody(body)}`;
}

export function verifyOwnerToken(token: string | undefined): { id: string; v: number } | null {
  if (!token || !canReadSessions()) return null;
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  if (!safeEqual(signature, signBody(body))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { id: string; v: number; exp: number };
    return typeof parsed.exp === "number" && Date.now() < parsed.exp ? { id: parsed.id, v: parsed.v } : null;
  } catch {
    return null;
  }
}

export async function startOwnerSession(id: string, version: number): Promise<void> {
  const store = await cookies();
  store.set(MARKETING_COOKIE, createOwnerToken(id, version), {
    httpOnly: true,
    secure: !isLocalDemoMode(),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
}

export async function endOwnerSession(): Promise<void> {
  const store = await cookies();
  store.delete(MARKETING_COOKIE);
}

const DUMMY_HASH = hashPassword(crypto.randomBytes(12).toString("hex"));
const DEMO_OWNER: OwnerSession = {
  id: "staff-first-owner",
  name: "Peter Currey",
  email: "owner@avorria.local",
  role: "owner",
};

/**
 * Verifies the owner session against `public.control_records` (`collection = 'staff'`)
 * on every request, enforcing `role === 'owner'`, `active === true`, and `sessionVersion`.
 */
export const currentOwner = cache(async (): Promise<OwnerSession | null> => {
  const token = (await cookies()).get(MARKETING_COOKIE)?.value;
  const parsed = verifyOwnerToken(token);
  if (!parsed) return null;

  if (!isSupabaseAdminConfigured()) {
    if (isLocalDemoMode() && parsed.id === DEMO_OWNER.id && parsed.v === 1) {
      return DEMO_OWNER;
    }
    return null;
  }

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("control_records")
    .select("id, data")
    .eq("collection", "staff")
    .eq("id", parsed.id)
    .maybeSingle();

  if (error || !data) return null;
  const staff = data.data as StaffRecord;
  if (!staff.active || staff.role !== "owner" || staff.sessionVersion !== parsed.v) {
    return null;
  }
  return {
    id: data.id,
    name: staff.name,
    email: staff.email,
    role: "owner",
  };
});

export async function requireOwner(): Promise<OwnerSession> {
  const owner = await currentOwner();
  if (!owner) redirect("/login");
  return owner;
}

export async function signInOwner(email: string, password: string): Promise<{ error?: string }> {
  const normalisedEmail = email.trim().toLowerCase();
  const wrong = "That email and password don't match an active owner account.";

  if (!isSupabaseAdminConfigured()) {
    if (isLocalDemoMode() && normalisedEmail === DEMO_OWNER.email && password === "AvorriaDemo2026!") {
      await startOwnerSession(DEMO_OWNER.id, 1);
      return {};
    }
    return { error: "Supabase service credentials are not configured on this server." };
  }

  const supabase = createSupabaseAdminClient();
  const { data: rows, error } = await supabase
    .from("control_records")
    .select("id, data")
    .eq("collection", "staff");

  if (error || !rows) {
    return { error: "Unable to verify owner credentials right now." };
  }

  const match = rows.find((r) => (r.data as StaffRecord).email?.toLowerCase() === normalisedEmail);
  const staff = match?.data as StaffRecord | undefined;

  if (!match || !staff?.active || staff.role !== "owner" || !staff.passwordHash) {
    verifyPassword(password, DUMMY_HASH);
    return { error: wrong };
  }

  if (staff.lockedUntil && staff.lockedUntil > new Date().toISOString()) {
    return { error: "Too many wrong tries. Wait 15 minutes, then try again." };
  }

  if (!verifyPassword(password, staff.passwordHash)) {
    await changeStaff(match.id, (s) => {
      const failedLogins = (s.failedLogins ?? 0) + 1;
      return failedLogins >= 5
        ? { ...s, failedLogins: 0, lockedUntil: new Date(Date.now() + 15 * 60_000).toISOString() }
        : { ...s, failedLogins };
    });
    return { error: wrong };
  }

  await changeStaff(match.id, (s) => ({
    ...s,
    failedLogins: 0,
    lockedUntil: undefined,
    lastLoginAt: new Date().toISOString(),
  }));

  await startOwnerSession(match.id, staff.sessionVersion);
  return {};
}

const MAX_TRIES = 5;

/**
 * Changes a staff record only if nobody else has since it was read, and tries again if they have.
 * The main admin edits the same records, so a plain save here could undo a change made there.
 */
async function changeStaff(id: string, change: (staff: StaffRecord) => StaffRecord): Promise<void> {
  const supabase = createSupabaseAdminClient();
  for (let i = 0; i < MAX_TRIES; i++) {
    const { data: row, error } = await supabase
      .from("control_records")
      .select("data, version")
      .eq("collection", "staff")
      .eq("id", id)
      .maybeSingle();
    if (error || !row) break;
    const { data: saved, error: saveError } = await supabase
      .from("control_records")
      .update({ data: change(row.data as StaffRecord), version: row.version + 1 })
      .eq("collection", "staff")
      .eq("id", id)
      .eq("version", row.version)
      .select("id");
    if (saveError) break;
    if (saved.length > 0) return;
  }
  console.error("Sign-in details not saved to the staff record", { id });
}
