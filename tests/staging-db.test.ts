import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  computeLockExpiryIso,
  computeRetryDelayMs,
  generateLockToken,
  nextStatusAfterFailure,
} from "@/lib/jobs/queue";

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  "supabase/migrations/202612300001_marketing_intelligence_foundation.sql"
);

async function setupIsolatedStagingDb() {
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
  return db;
}

describe("Directive 016 — PostgreSQL 17 Staging Migration & Security Validation", () => {
  it("1–5. Installs cleanly with 0 marketing tables, and rejects partial schemas, full 44-table re-runs, incompatible functions, and incompatible triggers", async () => {
    const sql = readFileSync(MIGRATION_PATH, "utf8");

    // Test 2: Rejection of partial marketing schema
    const partialDb = await setupIsolatedStagingDb();
    await partialDb.exec(`create table public.marketing_settings (id uuid primary key);`);
    await expect(partialDb.exec(sql)).rejects.toThrow(/requires zero existing public\.marketing_\* relations/);

    // Test 4: Rejection of incompatible pre-existing function
    const badFnDb = await setupIsolatedStagingDb();
    await badFnDb.exec(`create function public.marketing_set_updated_at() returns trigger language plpgsql as $$ begin return new; end; $$;`);
    await expect(badFnDb.exec(sql)).rejects.toThrow(/found pre-existing public\.marketing_\* functions/);

    // Test 5: Rejection of incompatible pre-existing trigger
    const badTrgDb = await setupIsolatedStagingDb();
    await badTrgDb.exec(`
      create function public.dummy_trg() returns trigger language plpgsql as $$ begin return new; end; $$;
      create trigger trg_marketing_fake before update on public.control_records for each row execute function public.dummy_trg();
    `);
    await expect(badTrgDb.exec(sql)).rejects.toThrow(/found pre-existing trg_marketing_\* triggers/);

    // Test 1: Clean initial installation with zero marketing tables
    const cleanDb = await setupIsolatedStagingDb();
    await cleanDb.exec(sql);

    const tablesRes = await cleanDb.query<{ table_name: string }>(
      `select table_name from information_schema.tables where table_schema = 'public' and table_name like 'marketing_%' order by table_name`
    );
    expect(tablesRes.rows.length).toBe(44);

    // Test 3: Rejection of all 44 pre-existing tables on re-run (initial-install safeguard)
    await expect(cleanDb.exec(sql)).rejects.toThrow(/requires zero existing public\.marketing_\* relations/);
  }, 20000);

  it("6–12. Verifies function grants/roles, UTC budget boundaries, NULL/invalid budget args, concurrency, ownership FKs, and non-negative metrics", async () => {
    const db = await setupIsolatedStagingDb();
    const sql = readFileSync(MIGRATION_PATH, "utf8");
    await db.exec(sql);
    await db.exec(`grant select, insert, update, delete on all tables in schema public to service_role;`);

    // Test 6: Function grants & execution under intended roles
    await expect(
      db.transaction(async (tx) => {
        await tx.exec(`set local role anon;`);
        return tx.query(`select * from public.marketing_reserve_ai_budget('openai', 'test', 'gpt-4.1', 10, null, false)`);
      })
    ).rejects.toThrow(/permission denied/);

    const serviceRes = await db.transaction(async (tx) => {
      await tx.exec(`set local role service_role;`);
      return tx.query<{ allowed: boolean; reason: string }>(
        `select allowed, reason from public.marketing_reserve_ai_budget('openai', 'competitor-analysis', 'gpt-4.1', 100, 200, false)`
      );
    });
    expect(serviceRes.rows[0].allowed).toBe(true);

    // Test 7: UTC day boundary (yesterday UTC usage does not count toward today's UTC budget)
    await db.exec(`
      insert into public.marketing_api_usage (provider_key, feature_area, model_name, estimated_cost_pence, reservation_status, occurred_at)
      values ('openai', 'competitor-analysis', 'gpt-4.1', 490, 'settled', (date_trunc('day', now() at time zone 'utc') at time zone 'utc') - interval '1 minute');
    `);
    const utcDayCheck = await db.query<{ allowed: boolean }>(
      `select allowed from public.marketing_reserve_ai_budget('openai', 'competitor-analysis', 'gpt-4.1', 50, 200, false)`
    );
    expect(utcDayCheck.rows[0].allowed).toBe(true);

    // Test 8: NULL and invalid budget arguments
    const nullEssential = await db.query<{ allowed: boolean; reason: string }>(
      `select allowed, reason from public.marketing_reserve_ai_budget('openai', 'competitor-analysis', 'gpt-4.1', 10, 200, null)`
    );
    expect(nullEssential.rows[0]).toEqual({ allowed: false, reason: "p_is_essential cannot be null." });

    const negCap = await db.query<{ allowed: boolean; reason: string }>(
      `select allowed, reason from public.marketing_reserve_ai_budget('openai', 'competitor-analysis', 'gpt-4.1', 10, -5, false)`
    );
    expect(negCap.rows[0]).toEqual({ allowed: false, reason: "Workflow daily cap cannot be negative." });

    const emptyProvider = await db.query<{ allowed: boolean; reason: string }>(
      `select allowed, reason from public.marketing_reserve_ai_budget('   ', 'competitor-analysis', 'gpt-4.1', 10, null, false)`
    );
    expect(emptyProvider.rows[0]).toEqual({ allowed: false, reason: "Invalid provider_key." });

    // Test 9 & 10: Workflow budget enforcement (100 + 50 = 150 used; +60 exceeds 200 workflow cap)
    const wfBlocked = await db.query<{ allowed: boolean; reason: string }>(
      `select allowed, reason from public.marketing_reserve_ai_budget('openai', 'competitor-analysis', 'gpt-4.1', 60, 200, false)`
    );
    expect(wfBlocked.rows[0]).toEqual({ allowed: false, reason: "Workflow daily budget cap reached." });

    // Test 11: Competitor/domain ownership FK enforcement on marketing_competitor_changes
    await db.exec(`
      insert into public.marketing_competitors (id, name) values
        ('10000000-0000-0000-0000-000000000001', 'Comp A'),
        ('10000000-0000-0000-0000-000000000002', 'Comp B');
      insert into public.marketing_competitor_domains (id, competitor_id, url) values
        ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'https://comp-a.example');
    `);
    await expect(
      db.exec(`
        insert into public.marketing_competitor_changes (competitor_id, domain_id, change_category, new_observation, source_url)
        values ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'pricing', 'Price drop', 'https://comp-a.example');
      `)
    ).rejects.toThrow();

    // Test 12: Negative snapshot metric rejection
    await expect(
      db.exec(`
        insert into public.marketing_landing_page_snapshots (page_path, snapshot_date, sessions, source_provider)
        values ('/services', '2026-12-30', -1, 'google_analytics');
      `)
    ).rejects.toThrow();
  });

  it("13–14. Enforces single concurrent running attempt, state transitions, recovery, and rollback on deliberate failure", async () => {
    const db = await setupIsolatedStagingDb();
    const sql = readFileSync(MIGRATION_PATH, "utf8");
    await db.exec(sql);

    const tokenA = generateLockToken();
    const futureLock = computeLockExpiryIso(300);

    await db.exec(`
      insert into public.marketing_jobs (id, job_type, status, priority, idempotency_key, scheduled_for)
      values ('50000000-0000-0000-0000-000000000001', 'competitor-check', 'pending', 80, 'job-1', now() - interval '1 minute');
    `);

    // Invalid state transition pending -> succeeded is rejected by trigger
    await expect(
      db.exec(`update public.marketing_jobs set status = 'succeeded' where id = '50000000-0000-0000-0000-000000000001';`)
    ).rejects.toThrow(/Invalid marketing_jobs status transition/);

    // Claim job
    await db.query(
      `update public.marketing_jobs set status = 'running', locked_until = $1, lock_token = $2, attempt_count = 1 where id = '50000000-0000-0000-0000-000000000001'`,
      [futureLock, tokenA]
    );

    // Test 13: Only one running attempt allowed per job
    await db.exec(`
      insert into public.marketing_job_attempts (job_id, attempt_number, status)
      values ('50000000-0000-0000-0000-000000000001', 1, 'running');
    `);
    await expect(
      db.exec(`
        insert into public.marketing_job_attempts (job_id, attempt_number, status)
        values ('50000000-0000-0000-0000-000000000001', 2, 'running');
      `)
    ).rejects.toThrow();

    expect(computeRetryDelayMs(1, "transient")).toBe(5 * 60_000);
    expect(nextStatusAfterFailure(3, 3, "transient")).toBe("dead_letter");

    // Test 14: Rollback after deliberate migration failure leaves 0 marketing_* tables
    const rollbackDb = await setupIsolatedStagingDb();
    const brokenSql = sql.replace("commit;", "select 1/0;\ncommit;");
    await expect(rollbackDb.exec(brokenSql)).rejects.toThrow(/division by zero/);
    await rollbackDb.exec(`rollback;`).catch(() => {});
    const afterRollback = await rollbackDb.query<{ count: string }>(
      `select count(*)::text as count from information_schema.tables where table_schema = 'public' and table_name like 'marketing_%'`
    );
    expect(Number(afterRollback.rows[0].count)).toBe(0);
  }, 20000);
});
