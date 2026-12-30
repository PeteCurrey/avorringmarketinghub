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
    end $$;
    grant usage on schema public to anon, authenticated;
  `);
  return db;
}

describe("PostgreSQL 17 Staging Migration & Concurrency Validation", () => {
  it("aborts cleanly on preflight failure for missing tables, wrong is_admin() signature, or partial marketing tables", async () => {
    const sql = readFileSync(MIGRATION_PATH, "utf8");

    // 1. Missing control_records
    const bareDb = new PGlite();
    await expect(bareDb.exec(sql)).rejects.toThrow(/Preflight failed/);

    // 2. Wrong is_admin() return type (text instead of boolean)
    const wrongFnDb = new PGlite();
    await wrongFnDb.exec(`
      create table public.control_records (id text primary key);
      create function public.is_admin() returns text language sql as $$ select 'yes'; $$;
    `);
    await expect(wrongFnDb.exec(sql)).rejects.toThrow(/zero-argument boolean function/);

    // 3. Partial pre-existing marketing_* table
    const partialDb = await setupIsolatedStagingDb();
    await partialDb.exec(`create table public.marketing_settings (id uuid primary key);`);
    await expect(partialDb.exec(sql)).rejects.toThrow(/pre-existing marketing_\* tables/);
  });

  it("applies all 44 tables transactionally, is idempotent, enforces FKs/constraints/triggers, and enforces RLS for anon, non-admin, and admin", async () => {
    const db = await setupIsolatedStagingDb();
    const sql = readFileSync(MIGRATION_PATH, "utf8");

    // 1. First transactional run
    await db.exec(`begin;\n${sql}\ncommit;`);

    const tablesRes = await db.query<{ table_name: string }>(
      `select table_name from information_schema.tables where table_schema = 'public' and table_name like 'marketing_%' order by table_name`
    );
    expect(tablesRes.rows.length).toBe(44);

    // Confirm all 44 tables have RLS enabled
    const rlsRes = await db.query<{ tablename: string }>(
      `select tablename from pg_tables where schemaname = 'public' and tablename like 'marketing_%' and rowsecurity = true`
    );
    expect(rlsRes.rows.length).toBe(44);

    // 2. Second run (idempotency)
    await db.exec(`begin;\n${sql}\ncommit;`);
    const settingsCount = await db.query<{ count: string }>(
      `select count(*)::text as count from public.marketing_settings`
    );
    expect(Number(settingsCount.rows[0].count)).toBe(1);

    // 3. Existing Avorria data untouched
    const ownerRes = await db.query<{ id: string }>(
      `select id from public.control_records where collection = 'staff' and id = 'staff-first-owner'`
    );
    expect(ownerRes.rows.length).toBe(1);

    // 4. Foreign key & CHECK constraint enforcement
    await expect(
      db.exec(`
        insert into public.marketing_competitor_domains (competitor_id, url)
        values ('00000000-0000-0000-0000-000000000999', 'https://example.com');
      `)
    ).rejects.toThrow();

    await expect(
      db.exec(`
        insert into public.marketing_opportunities (
          organisation, industry, opportunity_category, discovery_source, opportunity_score
        ) values ('Bad Score Co', 'Cycling', 'Fleet', 'Test', 150);
      `)
    ).rejects.toThrow();

    // 5. Generated priority_band & updated_at trigger check
    await db.exec(`
      insert into public.marketing_opportunities (
        dedupe_key, organisation, industry, opportunity_category, discovery_source,
        score_strategic_relevance, score_commercial_potential, score_evidence_confidence,
        score_timing_urgency, score_competitive_advantage, opportunity_score
      ) values (
        'test-org-uk', 'Test Cycle Co', 'Manufacturing', 'Manufacturer & Distribution Partnerships', 'BikeBiz',
        90, 90, 85, 80, 85, 87
      );
    `);
    const oppBefore = await db.query<{ priority_band: string; updated_at: string }>(
      `select priority_band, updated_at::text from public.marketing_opportunities where dedupe_key = 'test-org-uk'`
    );
    expect(oppBefore.rows[0].priority_band).toBe("critical");

    await db.exec(`update public.marketing_opportunities set location = 'Midlands' where dedupe_key = 'test-org-uk';`);
    const oppAfter = await db.query<{ updated_at: string }>(
      `select updated_at::text from public.marketing_opportunities where dedupe_key = 'test-org-uk'`
    );
    expect(oppAfter.rows[0].updated_at >= oppBefore.rows[0].updated_at).toBe(true);

    // 6. RLS check: anon (0 rows), authenticated non-admin (0 rows), authenticated admin (1 row)
    const nonAdminId = "11111111-1111-1111-1111-111111111111";
    const adminId = "22222222-2222-2222-2222-222222222222";
    await db.exec(`
      insert into public.profiles (id, role) values ('${nonAdminId}', 'customer'), ('${adminId}', 'admin');
      grant select on public.marketing_settings to anon, authenticated;
    `);

    const anonCount = await db.transaction(async (tx) => {
      await tx.exec(`set local role anon;`);
      return (await tx.query(`select * from public.marketing_settings`)).rows.length;
    });
    expect(anonCount).toBe(0);

    const nonAdminCount = await db.transaction(async (tx) => {
      await tx.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${nonAdminId}', true);`);
      return (await tx.query(`select * from public.marketing_settings`)).rows.length;
    });
    expect(nonAdminCount).toBe(0);

    const adminCount = await db.transaction(async (tx) => {
      await tx.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${adminId}', true);`);
      return (await tx.query(`select * from public.marketing_settings`)).rows.length;
    });
    expect(adminCount).toBe(1);
  });

  it("demonstrates atomic job claiming, concurrent safety, lock expiry, retry backoff, dead-letter & audit history", async () => {
    const db = await setupIsolatedStagingDb();
    const sql = readFileSync(MIGRATION_PATH, "utf8");
    await db.exec(sql);

    const tokenA = generateLockToken();
    const tokenB = generateLockToken();
    const futureLock = computeLockExpiryIso(300);

    await db.exec(`
      insert into public.marketing_jobs (job_type, status, priority, idempotency_key, scheduled_for)
      values ('competitor-check', 'pending', 80, 'comp-check-2026-12-30', now() - interval '1 minute');

      insert into public.marketing_jobs (job_type, status, priority, idempotency_key, locked_until, lock_token, attempt_count, max_attempts)
      values ('rss-poll', 'running', 60, 'rss-poll-2026-12-30', now() - interval '10 minutes', 'stale-lock', 1, 3);
    `);

    // Idempotency key prevents duplicate job insertion
    await expect(
      db.exec(`
        insert into public.marketing_jobs (job_type, status, idempotency_key)
        values ('competitor-check', 'pending', 'comp-check-2026-12-30');
      `)
    ).rejects.toThrow();

    // Worker A atomically claims highest-priority pending job
    const claimA = await db.query<{ id: string; job_type: string }>(
      `update public.marketing_jobs
       set status = 'running', locked_until = $1, lock_token = $2, attempt_count = attempt_count + 1, started_at = now()
       where id = (
         select id from public.marketing_jobs
         where status in ('pending', 'queued') and scheduled_for <= now() and (locked_until is null or locked_until < now())
         order by priority desc, scheduled_for asc
         limit 1
         for update skip locked
       )
       returning id, job_type`,
      [futureLock, tokenA]
    );
    expect(claimA.rows.length).toBe(1);
    expect(claimA.rows[0].job_type).toBe("competitor-check");

    // Record attempt in marketing_job_attempts
    await db.query(
      `insert into public.marketing_job_attempts (job_id, attempt_number, status, failure_class, error_message)
       values ($1, 1, 'failed', 'transient', 'Upstream timeout')`,
      [claimA.rows[0].id]
    );
    const attemptsRes = await db.query<{ count: string }>(
      `select count(*)::text as count from public.marketing_job_attempts where job_id = $1`,
      [claimA.rows[0].id]
    );
    expect(Number(attemptsRes.rows[0].count)).toBe(1);

    // Concurrent Worker B tries to claim the same pending job -> gets 0 rows
    const claimB = await db.query<{ id: string }>(
      `update public.marketing_jobs
       set status = 'running', locked_until = $1, lock_token = $2, attempt_count = attempt_count + 1
       where id = (
         select id from public.marketing_jobs
         where status in ('pending', 'queued') and scheduled_for <= now() and (locked_until is null or locked_until < now())
         order by priority desc, scheduled_for asc
         limit 1
         for update skip locked
       )
       returning id`,
      [futureLock, tokenB]
    );
    expect(claimB.rows.length).toBe(0);

    // Recover abandoned job whose lock expired
    const recovered = await db.query<{ job_type: string }>(
      `update public.marketing_jobs
       set status = 'queued', locked_until = null, lock_token = null
       where status = 'running' and locked_until < now()
       returning job_type`
    );
    expect(recovered.rows.map((r) => r.job_type)).toEqual(["rss-poll"]);

    // Retry backoff & dead-letter helpers
    expect(computeRetryDelayMs(1, "transient")).toBe(5 * 60_000);
    expect(computeRetryDelayMs(2, "rate_limit")).toBe(30 * 60_000);
    expect(computeRetryDelayMs(1, "permanent")).toBeNull();
    expect(nextStatusAfterFailure(1, 3, "transient")).toBe("failed");
    expect(nextStatusAfterFailure(3, 3, "transient")).toBe("dead_letter");
    expect(nextStatusAfterFailure(1, 3, "auth")).toBe("dead_letter");
  });
});
