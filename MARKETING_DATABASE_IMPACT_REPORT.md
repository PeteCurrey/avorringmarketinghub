# AVORRIA MARKETING INTELLIGENCE — DATABASE IMPACT REPORT

**Target Database:** `srwnksmwmnctpuntsdxf` (`Avorria Performance`)  
**Existing Tables:** 70 tables in `public` (0 modified)  
**Proposed New Tables:** 37 tables in `public` (all `marketing_*`)

---

## 1. Non-Duplication Verification

`marketing.avorria.com` does **not** duplicate existing Avorria business entities:
- **Customers & Leads:** Read from `public.control_records` (`collection IN ('clients', 'leads', 'chats')`) and `public.intake_requests`.
- **Bookings & Visits:** Read from `public.control_records` (`collection = 'jobs'`) and `public.booking_requests` / `public.engineering_jobs`.
- **Services & Pricing:** Read from `public.services` and `public.control_records` (`collection = 'settings'`).
- **Revenue & Ledger:** Read from `public.control_records` (`collection IN ('invoices', 'quotes', 'careplans', 'gifts', 'tracker_orders')`) and `public.financial_ledger_entries`.
- **Attribution Linkage:** `marketing_campaigns.utm_campaign` and `marketing_content` link to first-party Avorria bookings/enquiries at query time without copying customer PII into marketing tables.

---

## 2. Object-by-Object Impact Report

| # | Object Name | Type | Impact on Existing Schema | Primary Key / Constraints | Purpose & Retention |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 0 | `public.marketing_set_updated_at()` | Function | None (new) | `SECURITY DEFINER`, `search_path = public` | Auto-updates `updated_at` |
| 1 | `marketing_settings` | Table | None | `id` UUID PK, `singleton_key` UNIQUE | Owner config, AI caps, retention |
| 2 | `marketing_integrations` | Table | None | `id` UUID PK, `provider_key` UNIQUE | Provider connection state |
| 3 | `marketing_api_usage` | Table | None | `id` UUID PK, indexed `occurred_at` | Token, request & spend tracking |
| 4 | `marketing_audit_logs` | Table | None | `id` UUID PK, indexed `created_at` | Immutable owner audit trail |
| 5 | `marketing_competitor_categories` | Table | None | `id` UUID PK, `slug` UNIQUE | Configurable categories (9 seeded) |
| 6 | `marketing_competitors` | Table | None | `id` UUID PK, `archived_at` | Competitor profiles |
| 7 | `marketing_competitor_category_map` | Table | None | Composite PK `(competitor_id, category_id)` | M:N category assignment |
| 8 | `marketing_competitor_domains` | Table | None | `id` UUID PK, UNIQUE `(competitor_id, url)` | Monitored URLs per competitor |
| 9 | `marketing_competitor_snapshots` | Table | None | `id` UUID PK, FK `competitor_id`, `domain_id` | Normalised text + SHA-256 hash |
| 10 | `marketing_competitor_changes` | Table | None | `id` UUID PK, FK `competitor_id`, `domain_id` | Detected diffs + AI assessment |
| 11 | `marketing_keyword_groups` | Table | None | `id` UUID PK, `slug` UNIQUE | Thematic groups (14 seeded) |
| 12 | `marketing_keywords` | Table | None | `id` UUID PK, UNIQUE `(keyword, geographic_target)` | Keyword DB & current rank |
| 13 | `marketing_keyword_snapshots` | Table | None | `id` UUID PK, FK `keyword_id` | Historical rank/volume snapshots |
| 14 | `marketing_keyword_opportunities` | Table | None | `id` UUID PK, FK `keyword_id` | Content gaps & briefs |
| 15 | `marketing_social_accounts` | Table | None | `id` UUID PK, UNIQUE `(platform, profile_url)` | Competitor & own social accounts |
| 16 | `marketing_social_posts` | Table | None | `id` UUID PK, UNIQUE `(account_id, post_url)` | Captured public posts |
| 17 | `marketing_social_snapshots` | Table | None | `id` UUID PK, FK `account_id` | Periodic account metrics |
| 18 | `marketing_sources` | Table | None | `id` UUID PK | Unlimited RSS/web/API sources |
| 19 | `marketing_source_runs` | Table | None | `id` UUID PK, FK `source_id` | Collection run log |
| 20 | `marketing_articles` | Table | None | `id` UUID PK, UNIQUE `canonical_url`, `content_fingerprint` | Deduplicated industry news |
| 21 | `marketing_article_entities` | Table | None | `id` UUID PK, UNIQUE `(article_id, entity_name, entity_type)` | Extracted orgs/brands/topics |
| 22 | `marketing_event_sources` | Table | None | `id` UUID PK, `url` UNIQUE | Event feed/organiser sources |
| 23 | `marketing_events` | Table | None | `id` UUID PK, FK `source_id` | Cycling events calendar |
| 24 | `marketing_brand_mentions` | Table | None | `id` UUID PK, UNIQUE `(subject_name, source_url)` | Brand & reputation mentions |
| 25 | `marketing_ai_visibility_queries` | Table | None | `id` UUID PK, `query_text` UNIQUE | Tracked AI search prompts |
| 26 | `marketing_ai_visibility_results` | Table | None | `id` UUID PK, FK `query_id` | Platform mention & citation checks |
| 27 | `marketing_campaigns` | Table | None | `id` UUID PK, `utm_campaign` UNIQUE | Campaigns & UTM tracking |
| 28 | `marketing_content` | Table | None | `id` UUID PK, FK `campaign_id` | Drafts & owner-approved assets |
| 29 | `marketing_opportunities` | Table | None | `id` UUID PK, `archived_at` | Commercial BD pipeline + score |
| 30 | `marketing_alert_rules` | Table | None | `id` UUID PK | Custom alert trigger rules |
| 31 | `marketing_notifications` | Table | None | `id` UUID PK, FK `rule_id` | Unread/snoozed/archived alerts |
| 32 | `marketing_automations` | Table | None | `id` UUID PK, `slug` UNIQUE (12 seeded, `enabled=false`) | Scheduled job config & locks |
| 33 | `marketing_automation_runs` | Table | None | `id` UUID PK, FK `automation_id` | Execution & retry history |
| 34 | `marketing_ai_conversations` | Table | None | `id` UUID PK | Morgan persistent threads |
| 35 | `marketing_ai_messages` | Table | None | `id` UUID PK, FK `conversation_id` | Messages + evidence + citations |
| 36 | `marketing_reports` | Table | None | `id` UUID PK | Saved briefings & strategy reports |
| 37 | `marketing_recommendations` | Table | None | `id` UUID PK | Proactive recommendations + owner approval/feedback |

---

## 3. Simplification Assessment

We evaluated merging tables (e.g., collapsing `marketing_competitor_snapshots` + `marketing_competitor_changes`, or `marketing_sources` + `marketing_event_sources`). Keeping them separate is **justified**:
- **Snapshot vs. Change separation** keeps high-volume raw page text out of operational change feeds and makes 30/90/180/365-day queries fast.
- **Source vs. Run separation** preserves clean configuration vs. append-only execution logs for data retention pruning.
- **Campaign vs. Content separation** enforces draft-only content approval workflows independent of campaign budgets and UTM attribution.
