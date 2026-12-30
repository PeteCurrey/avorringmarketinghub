# FINAL BLOCKERS AND APPROVALS — AVORRIA MARKETING INTELLIGENCE

| # | Dependency / Gate | Current Status | What Is Required | Approver |
| :-: | :--- | :---: | :--- | :--- |
| 1 | **Multi-Session PG17 Concurrency Test** | **Pending Staging DB** | Run `STAGING_POSTGRES_URL="postgres://..." node tests/pg17-concurrency.mjs` against a real multi-session PostgreSQL 17 staging database or Supabase branch. | Pete (Owner) |
| 2 | **Production Supabase Migration** | **NO-GO (Held)** | Explicit approval to apply `202612300001_marketing_intelligence_foundation.sql` (`SHA-256: 450489aaaf3f463667ff1a4403f1ea0e78b1fb0ec49095d5df871911f6cb5b43`) to `srwnksmwmnctpuntsdxf`. | Pete (Owner) |
| 3 | **Cloudflare Worker Secrets** | **Not Configured** | Set `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `MARKETING_AUTH_SECRET`, `CRON_SECRET`. | Pete (Owner) |
| 4 | **Cloudflare Deployment** | **NO-GO** | Deploy via `pnpm run build:cloudflare && npx wrangler deploy` after migration + secrets. | Pete (Owner) |
| 5 | **OpenAI & Morgan Activation** | **NO-GO** | Implement Phase 5 Responses API handlers, set `OPENAI_API_KEY`, and explicitly enable automations in `/settings`. | Pete (Owner) |
| 6 | **External SEO/Social Providers** | **Not Configured** | Optional credentials for GA4, GSC, GBP, Semrush, Ahrefs, Meta, YouTube, TikTok, X, Reddit, Resend. | Pete (Owner) |
