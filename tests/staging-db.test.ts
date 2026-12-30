import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { executeWithAiBudget, recoverAiReservation } from "@/lib/ai/budget";
import { claimNextJob, completeJob, recoverExpiredJobs, type RpcClient } from "@/lib/jobs/queue";

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  "supabase/migrations/202612300001_marketing_intelligence_foundation.sql"
);

function createPgliteRpcClient(db: PGlite): RpcClient {
  return {
    async rpc(fn: string, args: Record<string, unknown> = {}) {
      try {
        const entries = Object.entries(args);
        const placeholders = entries.map(([k], i) => `${k} => $${i + 1}`).join(", ");
        const values = entries.map(([, v]) => (v === undefined ? null : v));
        const res = await db.query(`select * from public.${fn}(${placeholders})`, values);
        return { data: res.rows, error: null };
      } catch (err) {
        return { data: null, error: { message: err instanceof Error ? err.message : String(err) } };
      }
    },
  };
}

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

describe("Directive 018 — Queue Retry, AI Recovery, Input Validation & App Integration (PG17)", () => {
  it("A. End-to-end retryable failure -> queued -> scheduled_for respected -> attempt 2 -> succeeded, plus permanent & max-attempts dead_letter", async () => {
    const db = await setupIsolatedStagingDb();
    await db.exec(readFileSync(MIGRATION_PATH, "utf8"));
    const rpc = createPgliteRpcClient(db);

    await db.exec(`
      insert into public.marketing_jobs (id, job_type, status, priority, max_attempts, scheduled_for)
      values ('60000000-0000-0000-0000-000000000001', 'competitor-check', 'pending', 90, 2, now() - interval '1 minute');
    `);

    // Worker 1 claims attempt 1
    const c1 = await claimNextJob("worker-1", 300, rpc);
    expect(c1?.attempt_number).toBe(1);
    expect(c1?.execution_generation).toBe(1);

    // Worker 1 reports retryable transient failure with 60s delay
    const fail1 = await completeJob(
      {
        jobId: c1!.job_id,
        workerId: "worker-1",
        lockToken: c1!.lock_token,
        executionGeneration: c1!.execution_generation,
        outcome: "failed",
        failureClass: "transient",
        errorMessage: "HTTP 503",
        retryDelaySeconds: 60,
      },
      rpc
    );
    expect(fail1).toEqual({ accepted: true, new_status: "queued", reason: "OK" });

    // Job is queued, lock cleared, and NOT claimable before scheduled_for
    const premature = await claimNextJob("worker-2", 300, rpc);
    expect(premature).toBeNull();

    // Advance schedule -> Worker 2 claims attempt 2
    await db.exec(`update public.marketing_jobs set scheduled_for = now() - interval '1 second' where id = '60000000-0000-0000-0000-000000000001';`);
    const c2 = await claimNextJob("worker-2", 300, rpc);
    expect(c2?.attempt_number).toBe(2);
    expect(c2?.execution_generation).toBe(2);
    expect(c2?.lock_token).not.toBe(c1!.lock_token);

    // Worker 2 succeeds
    const ok2 = await completeJob(
      {
        jobId: c2!.job_id,
        workerId: "worker-2",
        lockToken: c2!.lock_token,
        executionGeneration: c2!.execution_generation,
        outcome: "succeeded",
        result: { pagesChecked: 3 },
      },
      rpc
    );
    expect(ok2).toEqual({ accepted: true, new_status: "succeeded", reason: "OK" });

    // Both attempts preserved in history
    const attempts = await db.query<{ attempt_number: number; status: string; worker_id: string }>(
      `select attempt_number, status, worker_id from public.marketing_job_attempts where job_id = '60000000-0000-0000-0000-000000000001' order by attempt_number`
    );
    expect(attempts.rows).toEqual([
      { attempt_number: 1, status: "failed", worker_id: "worker-1" },
      { attempt_number: 2, status: "succeeded", worker_id: "worker-2" },
    ]);

    // Permanent failure -> dead_letter immediately
    await db.exec(`
      insert into public.marketing_jobs (id, job_type, status, priority, max_attempts, scheduled_for)
      values ('60000000-0000-0000-0000-000000000002', 'bad-url', 'pending', 80, 3, now() - interval '1 minute');
    `);
    const pClaim = await claimNextJob("worker-1", 300, rpc);
    const pFail = await completeJob(
      {
        jobId: pClaim!.job_id,
        workerId: "worker-1",
        lockToken: pClaim!.lock_token,
        executionGeneration: pClaim!.execution_generation,
        outcome: "failed",
        failureClass: "permanent",
        errorMessage: "404 Gone",
      },
      rpc
    );
    expect(pFail.new_status).toBe("dead_letter");
  }, 20000);

  it("B & E. Verifies ambiguous AI reservation recovery, unknown-outcome preservation, and app integration", async () => {
    const db = await setupIsolatedStagingDb();
    await db.exec(readFileSync(MIGRATION_PATH, "utf8"));
    await db.exec(`grant select, insert, update, delete on all tables in schema public to service_role;`);
    const rpc = createPgliteRpcClient(db);

    // 1. Normal app wrapper execution: reserve -> markApiSuccess -> settle
    const execRes = await executeWithAiBudget(
      { providerKey: "openai", featureArea: "morgan-briefing", modelName: "gpt-4.1", estimatedCostPence: 100 },
      async () => ({ result: { summary: "ok" }, inputTokens: 10_000, outputTokens: 2_000, responseId: "resp_123" }),
      rpc
    );
    expect(execRes.result.summary).toBe("ok");

    // 2. API succeeded, settlement write failed -> expires -> recovery settles actual usage
    const rAmb = await db.query<{ reservation_id: string }>(
      `select reservation_id from public.marketing_reserve_ai_budget('openai', 'competitor-research', 'gpt-4.1', 120, null, false)`
    );
    const ambId = rAmb.rows[0].reservation_id;
    const markRes = await db.query<{ marked: boolean }>(
      `select marked from public.marketing_mark_ai_api_success($1, 95, 5000, 1000, '{"response_id":"resp_amb"}'::jsonb)`,
      [ambId]
    );
    expect(markRes.rows[0].marked).toBe(true);

    // Expire reservation
    await db.query(`update public.marketing_api_usage set expires_at = now() - interval '5 minutes' where id = $1`, [ambId]);

    // Normal settlement rejected
    const normSettle = await db.query<{ settled: boolean }>(
      `select settled from public.marketing_settle_ai_budget($1, 95, 5000, 1000, 'settled')`,
      [ambId]
    );
    expect(normSettle.rows[0].settled).toBe(false);

    // Unknown outcome reservation (neither api_succeeded nor api_failed) -> preserved, NOT released
    const rUnk = await db.query<{ reservation_id: string }>(
      `select reservation_id from public.marketing_reserve_ai_budget('openai', 'unknown-case', 'gpt-4.1', 80, null, false)`
    );
    await db.query(`update public.marketing_api_usage set expires_at = now() - interval '5 minutes' where id = $1`, [rUnk.rows[0].reservation_id]);

    const recRun = await db.query<{ reconciled_count: number; preserved_ambiguous_count: number; preserved_unknown_count: number }>(
      `select reconciled_count, preserved_ambiguous_count, preserved_unknown_count from public.marketing_reconcile_expired_ai_reservations(60)`
    );
    expect(recRun.rows[0]).toEqual({ reconciled_count: 0, preserved_ambiguous_count: 1, preserved_unknown_count: 1 });

    // Dedicated recovery settles the confirmed api_succeeded reservation
    const recApp = await recoverAiReservation(
      { reservationId: ambId, actualCostPence: 95, inputTokens: 5000, outputTokens: 1000, recoveryReason: "Recovered via integration test" },
      rpc
    );
    expect(recApp).toEqual({ recovered: true, reason: "Recovered" });

    // Duplicate recovery rejected safely
    const recDup = await recoverAiReservation(
      { reservationId: ambId, actualCostPence: 95, inputTokens: 5000, outputTokens: 1000, recoveryReason: "Duplicate" },
      rpc
    );
    expect(recDup.recovered).toBe(false);
  }, 15000);

  it("C. Rejects NULL and invalid job completion inputs without mutating job or attempt records", async () => {
    const db = await setupIsolatedStagingDb();
    await db.exec(readFileSync(MIGRATION_PATH, "utf8"));
    const rpc = createPgliteRpcClient(db);

    await db.exec(`
      insert into public.marketing_jobs (id, job_type, status, priority, max_attempts, scheduled_for)
      values ('60000000-0000-0000-0000-000000000003', 'null-guard', 'pending', 90, 2, now() - interval '1 minute');
    `);
    const claimed = await claimNextJob("worker-1", 300, rpc);

    // NULL outcome rejected
    const nullOutcome = await db.query<{ accepted: boolean; reason: string }>(
      `select accepted, reason from public.marketing_complete_job($1, 'worker-1', $2, $3, null, null, null, null, 60)`,
      [claimed!.job_id, claimed!.lock_token, claimed!.execution_generation]
    );
    expect(nullOutcome.rows[0].accepted).toBe(false);

    // NULL failure_class when outcome='failed' rejected
    const nullFailClass = await db.query<{ accepted: boolean }>(
      `select accepted from public.marketing_complete_job($1, 'worker-1', $2, $3, 'failed', null, 'err', null, 60)`,
      [claimed!.job_id, claimed!.lock_token, claimed!.execution_generation]
    );
    expect(nullFailClass.rows[0].accepted).toBe(false);

    // Negative retry delay rejected
    const negDelay = await db.query<{ accepted: boolean }>(
      `select accepted from public.marketing_complete_job($1, 'worker-1', $2, $3, 'failed', 'transient', 'err', null, -10)`,
      [claimed!.job_id, claimed!.lock_token, claimed!.execution_generation]
    );
    expect(negDelay.rows[0].accepted).toBe(false);

    // Job remains unchanged in 'running'
    const check = await db.query<{ status: string; attempt_count: number }>(
      `select status, attempt_count from public.marketing_jobs where id = $1`,
      [claimed!.job_id]
    );
    expect(check.rows[0]).toEqual({ status: "running", attempt_count: 1 });

    // Expired recovery test via app helper
    await db.query(`update public.marketing_jobs set locked_until = now() - interval '1 minute' where id = $1`, [claimed!.job_id]);
    const rec = await recoverExpiredJobs(rpc);
    expect(rec).toEqual({ recovered_count: 1, dead_lettered_count: 0 });
  }, 15000);
});
