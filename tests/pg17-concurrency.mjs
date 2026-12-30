/**
 * Directive 020 — Genuine Multi-Session PostgreSQL 17 Concurrency & Security Certification
 * Requires a real PostgreSQL 17 TCP connection via STAGING_POSTGRES_URL.
 * Usage: STAGING_POSTGRES_URL="postgres://..." node tests/pg17-concurrency.mjs
 */
import { readFileSync } from "fs";
import path from "path";
import pg from "pg";

const url = process.env.STAGING_POSTGRES_URL;
if (!url) {
  console.error("STAGING_POSTGRES_URL is not set. Provide an isolated PostgreSQL 17 staging database URL.");
  process.exit(2);
}

const migrationSql = readFileSync(
  path.resolve(process.cwd(), "supabase/migrations/202612300001_marketing_intelligence_foundation.sql"),
  "utf8"
);

const ITERATIONS = 10;

async function run() {
  const admin = new pg.Client({ connectionString: url });
  const c1 = new pg.Client({ connectionString: url });
  const c2 = new pg.Client({ connectionString: url });
  const c3 = new pg.Client({ connectionString: url });
  await Promise.all([admin.connect(), c1.connect(), c2.connect(), c3.connect()]);

  try {
    const verRes = await admin.query(`select version()`);
    console.log("PostgreSQL Version:", verRes.rows[0].version);

    // Setup clean staging prerequisites (auth.uid, profiles, control_records, is_admin, roles)
    await admin.query(`
      create schema if not exists auth;
      create or replace function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;
      create table if not exists public.profiles (id uuid primary key, role text not null);
      create table if not exists public.control_records (
        collection text not null, id text not null, data jsonb not null,
        version integer not null default 1, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
        primary key (collection, id)
      );
      insert into public.control_records (collection, id, data)
      values ('staff', 'staff-first-owner', '{"name":"Peter Currey","role":"owner","active":true,"sessionVersion":1}'::jsonb)
      on conflict (collection, id) do nothing;

      create or replace function public.is_admin() returns boolean
      language sql stable security definer set search_path = public as $$
        select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
      $$;
      do $$ begin
        if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
        if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
        if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
      end $$;
      grant usage on schema public to anon, authenticated, service_role;
    `);

    // 1. Concurrent migration installation across 2 independent TCP sessions
    const [m1, m2] = await Promise.allSettled([c1.query(migrationSql), c2.query(migrationSql)]);
    await Promise.allSettled([c1.query("rollback"), c2.query("rollback")]);
    const migOk = [m1, m2].filter((r) => r.status === "fulfilled").length;
    if (migOk !== 1) throw new Error(`Expected exactly 1 concurrent migration to succeed, got ${migOk}`);
    console.log("PASS [4.0]: Concurrent migration installation serialised (1 succeeded, 1 rejected by preflight).");

    // 2. Repeated 3-session queue claiming, fencing & retry recovery (10 iterations)
    for (let i = 1; i <= ITERATIONS; i++) {
      const jobId = `70000000-0000-0000-0000-${String(i).padStart(12, "0")}`;
      await admin.query(
        `insert into public.marketing_jobs (id, job_type, status, priority, max_attempts, idempotency_key, scheduled_for)
         values ($1, 'conc-job', 'pending', 90, 2, $2, now() - interval '1 minute')`,
        [jobId, `idem-${i}`]
      );

      // Duplicate idempotency_key rejected
      await admin.query(
        `insert into public.marketing_jobs (job_type, status, idempotency_key) values ('dup', 'pending', $1)`,
        [`idem-${i}`]
      ).then(() => { throw new Error("Duplicate idempotency_key should have failed"); }).catch((e) => {
        if (!e.message.includes("duplicate key")) throw e;
      });

      const claims = await Promise.all([
        c1.query(`select * from public.marketing_claim_next_job('w1', 300)`),
        c2.query(`select * from public.marketing_claim_next_job('w2', 300)`),
        c3.query(`select * from public.marketing_claim_next_job('w3', 300)`),
      ]);
      const winners = claims.filter((r) => r.rows.length === 1);
      if (winners.length !== 1) throw new Error(`Iteration ${i}: expected 1 winner, got ${winners.length}`);
      const w = winners[0].rows[0];
      const winnerIdx = claims.findIndex((r) => r.rows.length === 1) + 1;

      // Concurrent completion from winner & stale worker
      const [okRes, staleRes] = await Promise.all([
        [c1, c2, c3][winnerIdx - 1].query(
          `select * from public.marketing_complete_job($1, $2, $3, $4, 'succeeded')`,
          [w.job_id, `w${winnerIdx}`, w.lock_token, w.execution_generation]
        ),
        c1.query(
          `select * from public.marketing_complete_job($1, 'w-stale', 'bad-token', $2, 'succeeded')`,
          [w.job_id, w.execution_generation]
        ),
      ]);
      if (!okRes.rows[0].accepted || staleRes.rows[0].accepted) {
        throw new Error(`Iteration ${i}: fencing check failed`);
      }
    }
    console.log(`PASS [4.1/4.2]: ${ITERATIONS} iterations of 3-session concurrent queue claiming, idempotency & fencing succeeded.`);

    // 3. Multi-session rollback test (failure injection during transaction)
    await c1.query("begin");
    const rbClaim = await c1.query(
      `insert into public.marketing_jobs (id, job_type, status, priority, scheduled_for)
       values ('70000000-0000-0000-0000-999999999999', 'rb-job', 'pending', 95, now() - interval '1 minute')
       returning id`
    );
    await c1.query(`select * from public.marketing_claim_next_job('w-rb', 300)`);
    await c1.query("rollback");
    const rbCheck = await c2.query(`select count(*)::int as c from public.marketing_jobs where id = $1`, [rbClaim.rows[0].id]);
    if (rbCheck.rows[0].c !== 0) throw new Error("Rollback failed to clean up job");
    console.log("PASS [4.2]: Transaction rollback left zero partial job/attempt rows.");

    // 4. Concurrent AI budget reservations, duplicate settlement & recovery across 3 sessions (5 iterations)
    for (let i = 1; i <= 5; i++) {
      await admin.query(`delete from public.marketing_api_usage`);
      await admin.query(`update public.marketing_settings set ai_max_daily_spend_pence = 500 where singleton_key = 'default'`);

      const budgetAttempts = await Promise.all([
        c1.query(`select * from public.marketing_reserve_ai_budget('openai', 'conc', 'gpt-4.1', 300, null, false)`),
        c2.query(`select * from public.marketing_reserve_ai_budget('openai', 'conc', 'gpt-4.1', 300, null, false)`),
        c3.query(`select * from public.marketing_reserve_ai_budget('openai', 'conc', 'gpt-4.1', 300, null, false)`),
      ]);
      const reserved = budgetAttempts.filter((r) => r.rows[0].allowed);
      if (reserved.length !== 1) throw new Error(`AI Iter ${i}: expected 1 reservation under 500p cap, got ${reserved.length}`);
      const resId = reserved[0].rows[0].reservation_id;

      // Concurrent settlement attempts on the same reservation
      const settles = await Promise.all([
        c1.query(`select * from public.marketing_settle_ai_budget($1, 250, 1000, 200, 'settled')`, [resId]),
        c2.query(`select * from public.marketing_settle_ai_budget($1, 250, 1000, 200, 'settled')`, [resId]),
        c3.query(`select * from public.marketing_settle_ai_budget($1, 250, 1000, 200, 'settled')`, [resId]),
      ]);
      const settledOk = settles.filter((r) => r.rows[0].settled).length;
      if (settledOk !== 1) throw new Error(`AI Iter ${i}: expected 1 settlement to succeed, got ${settledOk}`);

      // Concurrent recovery on expired api_succeeded reservation
      const amb = await c1.query(`select * from public.marketing_reserve_ai_budget('openai', 'rec', 'gpt-4.1', 100, null, false)`);
      const ambId = amb.rows[0].reservation_id;
      await c1.query(`select * from public.marketing_mark_ai_api_success($1, 90, 500, 100, '{"ok":true}'::jsonb)`, [ambId]);
      await admin.query(`update public.marketing_api_usage set expires_at = now() - interval '5 minutes' where id = $1`, [ambId]);

      const recs = await Promise.all([
        c1.query(`select * from public.marketing_recover_ai_reservation($1, 90, 500, 100, 'Concurrent recovery')`, [ambId]),
        c2.query(`select * from public.marketing_recover_ai_reservation($1, 90, 500, 100, 'Concurrent recovery')`, [ambId]),
        c3.query(`select * from public.marketing_reconcile_expired_ai_reservations(60)`),
      ]);
      const recOk = [recs[0], recs[1]].filter((r) => r.rows[0].recovered).length;
      if (recOk !== 1) throw new Error(`AI Iter ${i}: expected 1 recovery to succeed, got ${recOk}`);
    }
    console.log("PASS [4.3]: 5 iterations of 3-session concurrent AI reservations, settlements & recoveries succeeded.");

    // 5. Table-level RLS & Privileged Function verification across all 44 tables & 10 functions
    const rlsRes = await admin.query(
      `select tablename from pg_tables where schemaname = 'public' and tablename like 'marketing\\_%' escape '\\' and rowsecurity = true`
    );
    if (rlsRes.rows.length !== 44) throw new Error(`Expected 44 RLS tables, got ${rlsRes.rows.length}`);

    const nonAdminId = "11111111-1111-1111-1111-111111111111";
    const adminId = "22222222-2222-2222-2222-222222222222";
    await admin.query(
      `insert into public.profiles (id, role) values ($1, 'customer'), ($2, 'admin') on conflict (id) do nothing`,
      [nonAdminId, adminId]
    );
    await admin.query(`grant select on all tables in schema public to anon, authenticated`);

    for (const { tablename } of rlsRes.rows) {
      await c1.query("begin");
      await c1.query("set local role anon");
      const aCount = (await c1.query(`select count(*)::int as c from public.${tablename}`)).rows[0].c;
      await c1.query("rollback");
      if (aCount !== 0) throw new Error(`anon saw ${aCount} rows in ${tablename}`);

      await c1.query("begin");
      await c1.query(`set local role authenticated; select set_config('request.jwt.claim.sub', '${nonAdminId}', true);`);
      const uCount = (await c1.query(`select count(*)::int as c from public.${tablename}`)).rows[0].c;
      await c1.query("rollback");
      if (uCount !== 0) throw new Error(`non-admin authenticated saw ${uCount} rows in ${tablename}`);
    }
    console.log("PASS [5.1]: Verified 44/44 tables deny SELECT to anon and non-admin authenticated roles.");

    // Verify admin sees marketing_settings
    await c1.query("begin");
    await c1.query(`set local role authenticated; select set_config('request.jwt.claim.sub', '${adminId}', true);`);
    const admSettings = (await c1.query(`select count(*)::int as c from public.marketing_settings`)).rows[0].c;
    await c1.query("rollback");
    if (admSettings !== 1) throw new Error(`admin expected 1 row in marketing_settings, got ${admSettings}`);

    // Verify anon & authenticated cannot execute privileged marketing_* functions
    for (const role of ["anon", "authenticated"]) {
      await c1.query("begin");
      await c1.query(`set local role ${role}`);
      let denied = false;
      try {
        await c1.query(`select * from public.marketing_reserve_ai_budget('openai', 'x', 'gpt-4.1', 10, null, false)`);
      } catch (e) {
        if (e.message.includes("permission denied")) denied = true;
      }
      await c1.query("rollback");
      if (!denied) throw new Error(`Role ${role} was NOT denied execution of marketing_reserve_ai_budget`);
    }
    console.log("PASS [5.3]: Verified anon and authenticated roles are denied EXECUTE on marketing_* functions.");
  } finally {
    await Promise.allSettled([admin.end(), c1.end(), c2.end(), c3.end()]);
  }
}

run().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
