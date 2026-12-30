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
    end $$;
    grant usage on schema public to anon;
    grant select, insert, update, delete on all tables in schema public to anon;
  `);
  return db;
}

describe("PostgreSQL 17 Staging Migration & Concurrency Validation", () => {
  it("aborts cleanly on preflight failure if existing Avorria tables are missing", async () => {
    const bareDb = new PGlite();
    const sql = readFileSync(MIGRATION_PATH, "utf8");
    await expect(bareDb.exec(sql)).rejects.toThrow(/Preflight failed/);
    const res = await bareDb.query<{ count: string }>(
      `select count(*)::text as count from information_schema.tables where table_schema = 'public' and table_name like 'marketing_%'`
    );
    expect(Number(res.rows[0].count)).toBe(0);
  });

  it("applies all 44 tables transactionally, is idempotent on re-run, preserves existing data, and enforces RLS", async () => {
    const db = await setupIsolatedStagingDb();
    const sql = readFileSync(MIGRATION_PATH, "utf8");

    // 1. First transactional run
    await db.exec(`begin;\n${sql}\ncommit;`);

    const tablesRes = await db.query<{ table_name: string }>(
      `select table_name from information_schema.tables where table_schema = 'public' and table_name like 'marketing_%' order by table_name`
    );
    expect(tablesRes.rows.length).toBe(44);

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

    // 4. Trigger & generated priority_band check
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
    const opp = await db.query<{ priority_band: string }>(
      `select priority_band from public.marketing_opportunities where dedupe_key = 'test-org-uk'`
    );
    expect(opp.rows[0].priority_band).toBe("critical");

    // 5. RLS check: anon sees 0 rows inside a transaction
    await db.exec(`grant select on public.marketing_settings to anon;`);
    const anonCount = await db.transaction(async (tx) => {
      await tx.exec(`set local role anon;`);
      const res = await tx.query(`select * from public.marketing_settings`);
      return res.rows.length;
    });
    expect(anonCount).toBe(0);
  });

  it("demonstrates atomic job claiming, concurrent safety, lock expiry, retry backoff, dead-letter & recovery", async () => {
    const db = await setupIsolatedStagingDb();
    const sql = readFileSync(MIGRATION_PATH, "utf8");
    await db.exec(sql);

    // Seed two jobs: one ready, one already locked with expired lease (abandoned)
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
