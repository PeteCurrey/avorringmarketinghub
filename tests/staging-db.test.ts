import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  "supabase/migrations/202612300001_marketing_intelligence_foundation.sql"
);

async function setupIsolatedStagingDb(opts: { includeRoles?: boolean } = {}) {
  const db = new PGlite();
  await db.exec(`
    create schema if not exists auth;
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    create table public.profiles (id uuid primary key, role text not null);
    create table public.control_records (
      collection text not null,
      id text not null,
      data jsonb not null,
      version integer not null default 1,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      primary key (collection, id)
    );
    insert into public.control_records (collection, id, data)
    values ('staff', 'staff-first-owner', '{"name":"Peter Currey","role":"owner","active":true,"sessionVersion":1}'::jsonb);

    create or replace function public.is_admin() returns boolean
    language sql stable security definer set search_path = public as $$
      select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
    $$;
  `);

  if (opts.includeRoles !== false) {
    await db.exec(`
      do $$ begin
        if not exists (select 1 from pg_roles where rolname = 'anon') then
          create role anon nologin;
        end if;
        if not exists (select 1 from pg_roles where rolname = 'authenticated') then
          create role authenticated nologin;
        end if;
        if not exists (select 1 from pg_roles where rolname = 'service_role') then
          create role service_role nologin bypassrls;
        end if;
      end $$;
      grant usage on schema public to anon, authenticated, service_role;
      grant select, insert, update, delete on all tables in schema public to service_role;
    `);
  }
  return db;
}

describe("Directive 017 — PostgreSQL 17 Migration, Security, AI Budget & Fenced Queue", () => {
  it("validates clean install, preflight failures (missing role, missing dep, existing relation/function), second-run failure, and rollback", async () => {
    const sql = readFileSync(MIGRATION_PATH, "utf8");

    // 1. Missing required role fails closed
    const noRoleDb = await setupIsolatedStagingDb({ includeRoles: false });
    await expect(noRoleDb.exec(sql)).rejects.toThrow(/required database role\(s\) missing/);

    // 2. Missing dependency (control_records) fails closed
    const bareDb = new PGlite();
    await bareDb.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin;`);
    await expect(bareDb.exec(sql)).rejects.toThrow(/public\.control_records does not exist/);

    // 3. Existing marketing relation fails closed
    const existingRelDb = await setupIsolatedStagingDb();
    await existingRelDb.exec(`create table public.marketing_settings (id uuid primary key);`);
    await expect(existingRelDb.exec(sql)).rejects.toThrow(/requires zero existing public\.marketing_\* relations/);

    // 4. Existing marketing function fails closed
    const existingFnDb = await setupIsolatedStagingDb();
    await existingFnDb.exec(`create function public.marketing_set_updated_at() returns trigger language plpgsql as $$ begin return new; end; $$;`);
    await expect(existingFnDb.exec(sql)).rejects.toThrow(/found pre-existing public\.marketing_\* functions/);

    // 5. Clean initial install + 44 tables + second run fails safely + existing operational schema untouched
    const cleanDb = await setupIsolatedStagingDb();
    await cleanDb.exec(sql);
    const tablesRes = await cleanDb.query<{ count: string }>(
      `select count(*)::text as count from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname like 'marketing\\_%' escape '\\' and c.relkind = 'r'`
    );
    expect(Number(tablesRes.rows[0].count)).toBe(44);
    await expect(cleanDb.exec(sql)).rejects.toThrow(/requires zero existing public\.marketing_\* relations/);
    await cleanDb.exec(`rollback;`).catch(() => {});

    const ownerRes = await cleanDb.query<{ id: string }>(
      `select id from public.control_records where collection = 'staff' and id = 'staff-first-owner'`
    );
    expect(ownerRes.rows.length).toBe(1);

    // 6. Rollback after deliberate failure leaves 0 marketing_* tables
    const rollbackDb = await setupIsolatedStagingDb();
    const brokenSql = sql.replace("commit;", "select 1/0;\ncommit;");
    await expect(rollbackDb.exec(brokenSql)).rejects.toThrow(/division by zero/);
    await rollbackDb.exec(`rollback;`).catch(() => {});
    const afterRollback = await rollbackDb.query<{ count: string }>(
      `select count(*)::text as count from information_schema.tables where table_schema = 'public' and table_name like 'marketing\\_%' escape '\\'`
    );
    expect(Number(afterRollback.rows[0].count)).toBe(0);
  }, 25000);

  it("verifies complete AI budget reservation lifecycle: reserve, settle, fail, double-settle, expiry reconciliation & ambiguous API preservation", async () => {
    const db = await setupIsolatedStagingDb();
    const sql = readFileSync(MIGRATION_PATH, "utf8");
    await db.exec(sql);
    await db.exec(`grant select, insert, update, delete on all tables in schema public to service_role;`);

    // 1. Reserve & settle
    const r1 = await db.query<{ allowed: boolean; reservation_id: string }>(
      `select allowed, reservation_id from public.marketing_reserve_ai_budget('openai', 'competitor-analysis', 'gpt-4.1', 200, 300, false)`
    );
    expect(r1.rows[0].allowed).toBe(true);

    const s1 = await db.query<{ settled: boolean }>(
      `select settled from public.marketing_settle_ai_budget($1, 180, 1200, 350, 'settled')`,
      [r1.rows[0].reservation_id]
    );
    expect(s1.rows[0].settled).toBe(true);

    // 2. Duplicate settlement rejected
    const s1Dup = await db.query<{ settled: boolean; reason: string }>(
      `select settled, reason from public.marketing_settle_ai_budget($1, 180, 1200, 350, 'settled')`,
      [r1.rows[0].reservation_id]
    );
    expect(s1Dup.rows[0].settled).toBe(false);
    expect(s1Dup.rows[0].reason).toMatch(/already finalized/);

    // 3. Reserve & fail -> releases budget (estimated_cost_pence = 0)
    const r2 = await db.query<{ allowed: boolean; reservation_id: string }>(
      `select allowed, reservation_id from public.marketing_reserve_ai_budget('openai', 'competitor-analysis', 'gpt-4.1', 100, 300, false)`
    );
    expect(r2.rows[0].allowed).toBe(true);
    const f2 = await db.query<{ settled: boolean }>(
      `select settled from public.marketing_settle_ai_budget($1, 0, 0, 0, 'failed')`,
      [r2.rows[0].reservation_id]
    );
    expect(f2.rows[0].settled).toBe(true);

    // Failed reservation cannot be settled afterward
    const f2Retry = await db.query<{ settled: boolean }>(
      `select settled from public.marketing_settle_ai_budget($1, 50, 100, 50, 'settled')`,
      [r2.rows[0].reservation_id]
    );
    expect(f2Retry.rows[0].settled).toBe(false);

    // 4. Essential feature still respects global daily cap (500p total; 180p used; 400p > 500p -> blocked)
    const rEssential = await db.query<{ allowed: boolean; reason: string }>(
      `select allowed, reason from public.marketing_reserve_ai_budget('openai', 'daily-briefing', 'gpt-4.1', 400, 100, true)`
    );
    expect(rEssential.rows[0]).toEqual({ allowed: false, reason: "Daily AI spend cap reached." });

    // 5. Expired reservation cannot be settled normally, and reconciliation handles abandoned vs ambiguous api_succeeded
    const rExp = await db.query<{ reservation_id: string }>(
      `select reservation_id from public.marketing_reserve_ai_budget('openai', 'news', 'gpt-4.1', 50, null, false)`
    );
    const rAmb = await db.query<{ reservation_id: string }>(
      `select reservation_id from public.marketing_reserve_ai_budget('openai', 'news', 'gpt-4.1', 60, null, false)`
    );
    await db.query(
      `update public.marketing_api_usage set expires_at = now() - interval '10 minutes' where id = any($1)`,
      [[rExp.rows[0].reservation_id, rAmb.rows[0].reservation_id]]
    );
    await db.query(
      `update public.marketing_api_usage set metadata = jsonb_build_object('api_succeeded', true) where id = $1`,
      [rAmb.rows[0].reservation_id]
    );

    const lateSettle = await db.query<{ settled: boolean; reason: string }>(
      `select settled, reason from public.marketing_settle_ai_budget($1, 50, 100, 50, 'settled')`,
      [rExp.rows[0].reservation_id]
    );
    expect(lateSettle.rows[0].settled).toBe(false);
    expect(lateSettle.rows[0].reason).toMatch(/expired/);

    const rec = await db.query<{ reconciled_count: number; preserved_ambiguous_count: number }>(
      `select reconciled_count, preserved_ambiguous_count from public.marketing_reconcile_expired_ai_reservations(60)`
    );
    expect(rec.rows[0]).toEqual({ reconciled_count: 1, preserved_ambiguous_count: 1 });
  }, 15000);

  it("verifies fenced job queue: atomic claiming, stale worker fencing, lock clearing, expired recovery & attempt consistency", async () => {
    const db = await setupIsolatedStagingDb();
    const sql = readFileSync(MIGRATION_PATH, "utf8");
    await db.exec(sql);

    await db.exec(`
      insert into public.marketing_jobs (id, job_type, status, priority, max_attempts, scheduled_for)
      values ('50000000-0000-0000-0000-000000000001', 'competitor-check', 'pending', 90, 2, now() - interval '1 minute');
    `);

    // Claim by worker-1
    const c1 = await db.query<{ job_id: string; execution_generation: string; attempt_number: number; lock_token: string }>(
      `select job_id, execution_generation::text, attempt_number, lock_token from public.marketing_claim_next_job('worker-1', 300)`
    );
    expect(c1.rows.length).toBe(1);
    expect(c1.rows[0].attempt_number).toBe(1);

    // Concurrent worker-2 gets 0 jobs
    const c2 = await db.query(`select * from public.marketing_claim_next_job('worker-2', 300)`);
    expect(c2.rows.length).toBe(0);

    // Stale worker with wrong token cannot complete job
    const badToken = await db.query<{ accepted: boolean }>(
      `select accepted from public.marketing_complete_job($1, 'worker-1', 'wrong-token', $2, 'succeeded')`,
      [c1.rows[0].job_id, Number(c1.rows[0].execution_generation)]
    );
    expect(badToken.rows[0].accepted).toBe(false);

    // Simulate expired lease -> recovery queues job and clears lock
    await db.query(`update public.marketing_jobs set locked_until = now() - interval '1 minute' where id = $1`, [c1.rows[0].job_id]);
    const rec = await db.query<{ recovered_count: number; dead_lettered_count: number }>(
      `select recovered_count, dead_lettered_count from public.marketing_recover_expired_jobs()`
    );
    expect(rec.rows[0]).toEqual({ recovered_count: 1, dead_lettered_count: 0 });

    // Worker-2 claims attempt 2 (generation 2)
    const c3 = await db.query<{ execution_generation: string; attempt_number: number; lock_token: string }>(
      `select execution_generation::text, attempt_number, lock_token from public.marketing_claim_next_job('worker-2', 300)`
    );
    expect(c3.rows[0].attempt_number).toBe(2);

    // Original worker-1 (generation 1) is fenced out
    const staleComplete = await db.query<{ accepted: boolean }>(
      `select accepted from public.marketing_complete_job($1, 'worker-1', $2, $3, 'succeeded')`,
      [c1.rows[0].job_id, c1.rows[0].lock_token, Number(c1.rows[0].execution_generation)]
    );
    expect(staleComplete.rows[0].accepted).toBe(false);

    // Worker-2 completes job -> locks cleared & finished_at set
    const okComplete = await db.query<{ accepted: boolean; new_status: string }>(
      `select accepted, new_status from public.marketing_complete_job($1, 'worker-2', $2, $3, 'succeeded', null, null, '{"ok":true}'::jsonb)`,
      [c1.rows[0].job_id, c3.rows[0].lock_token, Number(c3.rows[0].execution_generation)]
    );
    expect(okComplete.rows[0]).toEqual({ accepted: true, new_status: "succeeded" });

    const jobRow = await db.query<{ status: string; locked_until: string | null; worker_id: string | null; finished_at: string | null }>(
      `select status, locked_until::text, worker_id, finished_at::text from public.marketing_jobs where id = $1`,
      [c1.rows[0].job_id]
    );
    expect(jobRow.rows[0].status).toBe("succeeded");
    expect(jobRow.rows[0].locked_until).toBeNull();
    expect(jobRow.rows[0].worker_id).toBeNull();
    expect(jobRow.rows[0].finished_at).not.toBeNull();
  }, 15000);
});
