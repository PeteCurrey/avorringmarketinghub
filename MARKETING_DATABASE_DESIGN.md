# AVORRIA MARKETING INTELLIGENCE — DATABASE DESIGN

**Supabase Project:** `srwnksmwmnctpuntsdxf` (`Avorria Performance`, `eu-west-1`, PostgreSQL `17.12`)  
**Migration Strategy:** Strictly additive tables in `public` schema, all prefixed `marketing_` to avoid any collision with the 70 existing Avorria Performance tables.  
**Status:** Proposed design — **not yet applied to production**.

---

## 1. Design Principles

1. **Zero Destructive Changes:** Existing tables (`control_records`, `intake_requests`, `booking_requests`, `engineering_jobs`, `financial_ledger_entries`, `services`, `events`, etc.) are never altered or dropped.
2. **No Duplicate Business Records:** Customer, booking, service, and revenue truth is read directly from `control_records`, `intake_requests`, and relational tables.
3. **Relational Structure First:** UUID primary keys (`gen_random_uuid()`), explicit foreign keys, `created_at` / `updated_at` (`timestamptz`), soft-delete (`archived_at`) where appropriate, and `JSONB` reserved strictly for genuinely variable provider payloads.
4. **Snapshot Separation:** Current configuration/entity tables are kept separate from append-only historical snapshot tables (`*_snapshots`, `*_changes`, `*_runs`).
5. **Strict RLS:** Every `marketing_*` table has `ENABLE ROW LEVEL SECURITY`. Public/anon access is denied by default; policies permit access only to `public.is_admin()` (for Supabase Auth admin sessions) and server-side `service_role` calls (verified against `control_records` owner auth).

---

## 2. Proposed Tables (34 Tables)

### A. Settings, Integrations, Cost & Audit
1. `marketing_settings` — Singleton/workspace configuration (geography: UK / Midlands, timezone: `Europe/London`, currency: `GBP`, AI model, reasoning level, daily/monthly AI spend caps, data retention days, approval rules).
2. `marketing_integrations` — Provider registry (`openai`, `google_analytics`, `google_search_console`, `google_business_profile`, `semrush`, `ahrefs`, `meta`, `youtube`, `tiktok`, `x`, `reddit`, `resend`), status, permissions, last sync, last error, encrypted/reference config metadata (never raw secrets in client responses).
3. `marketing_api_usage` — Per-request tracking of OpenAI tokens/cost and external API calls, linked to automation or feature for budget enforcement.
4. `marketing_audit_logs` — Immutable owner action trail (actor_id, action, entity_type, entity_id, metadata, created_at).

### B. Competitor Intelligence
5. `marketing_competitor_categories` — Configurable categories (Mobile bicycle servicing, Independent workshops, Premium retailers, MTB specialists, E-bike specialists, etc.).
6. `marketing_competitors` — Core competitor profiles (name, website, description, location, target_market, services, pricing_summary, memberships_summary, geographic_coverage, positioning, strengths, weaknesses, monitoring_active, archived_at).
7. `marketing_competitor_category_map` — Many-to-many join between competitors and categories.
8. `marketing_competitor_domains` — Monitored URLs per competitor (homepage, pricing, services, memberships, news) with check frequency and active flag.
9. `marketing_competitor_snapshots` — Normalised page text, SHA-256 `content_hash`, HTTP status, fetched_at (prevents duplicate alerts).
10. `marketing_competitor_changes` — Detected diffs (competitor_id, domain_id, change_category, previous_observation, new_observation, evidence_url, ai_assessment, commercial_significance, recommended_response, detected_at).

### C. Search & SEO Intelligence
11. `marketing_keyword_groups` — Thematic groupings (Mobile bike servicing, MTB suspension, E-bike diagnostics, Fleet servicing, etc.).
12. `marketing_keywords` — Tracked keywords (keyword, group_id, search_intent, geographic_target, search_volume, volume_is_estimated, keyword_difficulty, current_ranking, previous_ranking, target_url, source_provider, last_checked_at, notes, archived_at).
13. `marketing_keyword_snapshots` — Historical rankings & volume over time (keyword_id, device, location, ranking_position, url_ranked, search_volume, provider, recorded_at).
14. `marketing_keyword_opportunities` — Content gaps, missing landing pages, cannibalisation, content decay, AI-generated content briefs.

### D. Social Intelligence
15. `marketing_social_accounts` — Monitored competitor and Avorria accounts (competitor_id nullable, is_own_account, platform, profile_url, username, account_category, monitoring_active, last_checked_at).
16. `marketing_social_posts` — Captured public posts (account_id, external_post_id, post_url, published_at, content_type, caption, hashtags, likes_count, comments_count, views_count, themes, source_provider, collected_at).
17. `marketing_social_snapshots` — Account-level periodic metrics (followers, publishing_frequency, engagement_rate_public, recorded_at).

### E. Cycling Industry Radar & Events
18. `marketing_sources` — Unlimited configurable news/industry sources (name, url, rss_url, source_type, category, frequency_minutes, enabled, last_success_at, last_error).
19. `marketing_source_runs` — Collection run history per source (status, items_found, items_new, error_message, started_at, finished_at).
20. `marketing_articles` — Deduplicated industry articles (`canonical_url` unique, `content_fingerprint` unique, headline, source_id, published_at, discovered_at, category, extracted_summary, geographic_relevance, ai_insights, commercial_relevance, recommended_action).
21. `marketing_article_entities` — Extracted organisations, brands, and topics linked to `marketing_articles`.
22. `marketing_event_sources` — Configurable event feed/organiser sources.
23. `marketing_events` — Cycling events calendar (name, organiser, start_date, end_date, venue, location, latitude, longitude, category, official_url, registration_url, status, source_id, last_verified_at, relevance_to_avorria, commercial_opportunity, recommended_actions, advance_alert_days, archived_at).

### F. Brand Monitoring & AI Search Visibility
24. `marketing_brand_mentions` — Mentions of Avorria / competitors (subject, source_url, source_name, snippet, sentiment, sentiment_confidence, is_verified_fact, discovered_at).
25. `marketing_ai_visibility_queries` — Configurable library of buyer-intent prompts.
26. `marketing_ai_visibility_results` — Recorded checks per query/platform (platform, avorria_mentioned, competitors_mentioned, cited_domains, cited_urls, mention_context, checked_at).

### G. Campaigns, Content Studio & Commercial Opportunities
27. `marketing_campaigns` — Campaigns (name, objective, target_audience, budget_pence, start_date, end_date, channels, utm_campaign, status, associated_keywords, associated_landing_pages, archived_at).
28. `marketing_content` — Drafts & approved assets (campaign_id, content_type, title, body_markdown, status `draft|approved|archived`, approved_at, approved_by, target_channel, scheduled_for).
29. `marketing_opportunities` — Commercial BD pipeline (organisation, website, industry, location, category, discovery_source, supporting_evidence, potential_service, estimated_value_pence, strategic_relevance, recommended_next_action, status, research_history, archived_at).

### H. Alerts, Automations & Morgan AI
30. `marketing_alert_rules` — Custom trigger rules (rule_type, condition_config, priority, delivery_mode `immediate|daily_digest|weekly_summary`, enabled).
31. `marketing_notifications` — Generated alerts (rule_id, title, body, category, priority, source_url, action_url, read_at, snoozed_until, archived_at, created_at).
32. `marketing_automations` — Scheduled workflows (slug unique, name, description, trigger_type, cron_expression, source_config, ai_instructions, enabled, locked_until, lock_token, last_run_at, next_run_at, last_status).
33. `marketing_automation_runs` — Execution history (automation_id, status, attempt, items_processed, error_message, started_at, finished_at).
34. `marketing_ai_conversations`, `marketing_ai_messages`, `marketing_reports` — Persistent Morgan conversations, evidence-structured messages, and saved intelligence reports.

*(Total: 36 cleanly normalised tables; zero changes to existing Avorria tables.)*
