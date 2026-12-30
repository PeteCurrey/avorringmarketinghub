/**
 * Genuine Multi-Session PostgreSQL 17 Concurrency Test Harness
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

async function run() {
  const c1 = new pg.Client({ connectionString: url });
  const c2 = new pg.Client({ connectionString: url });
  await Promise.all([c1.connect(), c2.connect()]);

  try {
    // D4. Concurrent migration installation across 2 independent sessions
    const [m1, m2] = await Promise.allSettled([c1.query(migrationSql), c2.query(migrationSql)]);
    const succeeded = [m1, m2].filter((r) => r.status === "fulfilled").length;
    if (succeeded !== 1) throw new Error(`Expected exactly 1 concurrent migration to succeed, got ${succeeded}`);

    // D1. Concurrent job claiming across 2 independent sessions
    await c1.query(`
      insert into public.marketing_jobs (id, job_type, status, priority, max_attempts, scheduled_for)
      values ('70000000-0000-0000-0000-000000000001', 'concurrent-test', 'pending', 99, 2, now() - interval '1 minute');
    `);
    const [j1, j2] = await Promise.all([
      c1.query(`select * from public.marketing_claim_next_job('session-1', 300)`),
      c2.query(`select * from public.marketing_claim_next_job('session-2', 300)`),
    ]);
    const claimedTotal = j1.rows.length + j2.rows.length;
    if (claimedTotal !== 1) throw new Error(`Expected 1 claimed job across 2 sessions, got ${claimedTotal}`);

    // D2. Concurrent AI budget reservations against 500p daily cap
    const [b1, b2] = await Promise.all([
      c1.query(`select * from public.marketing_reserve_ai_budget('openai', 'conc', 'gpt-4.1', 350, null, false)`),
      c2.query(`select * from public.marketing_reserve_ai_budget('openai', 'conc', 'gpt-4.1', 350, null, false)`),
    ]);
    const allowedCount = [b1.rows[0].allowed, b2.rows[0].allowed].filter(Boolean).length;
    if (allowedCount !== 1) throw new Error(`Expected exactly 1 budget reservation under 500p cap, got ${allowedCount}`);

    console.log("PASS: All independent-session PostgreSQL 17 concurrency checks succeeded.");
  } finally {
    await Promise.allSettled([c1.end(), c2.end()]);
  }
}

run().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
