# UPDATED PRODUCTION MIGRATION & ROLLBACK RUNBOOK — DIRECTIVE 016

**Target Supabase Project:** `srwnksmwmnctpuntsdxf`  
**Migration File:** `supabase/migrations/202612300001_marketing_intelligence_foundation.sql`  
**Expected SHA-256:** `7c4c838720eda6205d79fe5340361e29189dfc92fd7f2c6a55b32ccfc26b1cb1`

---

## 1. Pre-Migration Verification (Requires Explicit Owner Approval)
1. Verify `shasum -a 256 supabase/migrations/202612300001_marketing_intelligence_foundation.sql` equals `7c4c838720eda6205d79fe5340361e29189dfc92fd7f2c6a55b32ccfc26b1cb1`.
2. Confirm `srwnksmwmnctpuntsdxf` is `ACTIVE_HEALTHY` and has `0` existing `public.marketing_*` tables.
3. Execute the migration once inside its `BEGIN; ... COMMIT;` transaction.

## 2. Object-Specific Rollback Procedure (No Broad `CASCADE`)
Before any rollback, inspect external dependencies to ensure no non-marketing table references `marketing_*`:
```sql
select conrelid::regclass, conname
from pg_constraint
where confrelid in (
  select oid from pg_class where relnamespace = 'public'::regnamespace and relname like 'marketing\_%' escape '\'
)
and conrelid::regclass::text not like 'public.marketing_%';
```
If zero external dependencies exist, drop migration-owned objects **in reverse dependency order without `CASCADE`**:
1. Drop triggers (`trg_marketing_jobs_state_transition`, `trg_marketing_*_updated_at`).
2. Drop child tables first, then parent tables (`marketing_job_attempts`, `marketing_jobs`, `marketing_recommendations`, `marketing_reports`, `marketing_ai_messages`, `marketing_ai_conversations`, `marketing_automation_runs`, `marketing_automations`, `marketing_notifications`, `marketing_alert_rules`, `marketing_intelligence_links`, `marketing_opportunities`, `marketing_evidence_items`, `marketing_content`, `marketing_attribution_events`, `marketing_landing_page_snapshots`, `marketing_campaign_snapshots`, `marketing_campaigns`, `marketing_ai_visibility_results`, `marketing_ai_visibility_queries`, `marketing_brand_mentions`, `marketing_events`, `marketing_event_sources`, `marketing_article_entities`, `marketing_articles`, `marketing_source_runs`, `marketing_sources`, `marketing_social_snapshots`, `marketing_social_posts`, `marketing_social_accounts`, `marketing_keyword_opportunities`, `marketing_keyword_snapshots`, `marketing_keywords`, `marketing_keyword_groups`, `marketing_competitor_changes`, `marketing_competitor_snapshots`, `marketing_competitor_domains`, `marketing_competitor_category_map`, `marketing_competitors`, `marketing_competitor_categories`, `marketing_audit_logs`, `marketing_api_usage`, `marketing_integrations`, `marketing_settings`).
3. Drop the 3 migration-owned functions:
   - `DROP FUNCTION public.marketing_reserve_ai_budget(text, text, text, integer, integer, boolean);`
   - `DROP FUNCTION public.marketing_validate_job_transition();`
   - `DROP FUNCTION public.marketing_set_updated_at();`
