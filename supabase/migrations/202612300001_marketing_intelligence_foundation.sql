-- =============================================================================
-- AVORRIA MARKETING INTELLIGENCE — HARDENED ADDITIVE FOUNDATION MIGRATION
-- Target Supabase Project: srwnksmwmnctpuntsdxf (Avorria Performance)
-- Reconciles: Master Build Directive + Directive 014 + Directive 015 + Directive 016
--
-- SAFETY GUARANTEES:
-- 1. Explicit transactional execution (BEGIN ... COMMIT).
-- 2. Initial-install preflight: requires ZERO existing public.marketing_* relations,
--    functions, or triggers. Aborts on any partial, complete, or colliding object.
-- 3. No silent function/trigger/policy skipping.
-- 4. Zero DROP TABLE, zero TRUNCATE, zero ALTER on existing Avorria tables.
-- 5. SECURITY INVOKER functions with explicit search_path = public; EXECUTE granted
--    exclusively to service_role (revoked from PUBLIC, anon, authenticated).
-- 6. Post-creation verification of all 44 tables, RLS policies, triggers, and functions.
-- 7. Do NOT apply remotely until reviewed and approved by the owner.
-- =============================================================================

begin;

-- A2. Deterministic transaction-scoped advisory lock to serialize concurrent migration runs
select pg_advisory_xact_lock(hashtext('avorria_marketing_foundation_202612300001'));

-- -----------------------------------------------------------------------------
-- 0. INITIAL-INSTALL PREFLIGHT SAFETY CHECKS (ZERO EXISTING MARKETING OBJECTS)
-- -----------------------------------------------------------------------------
do $$
declare
  colliding_relations text[];
  colliding_functions text[];
  colliding_triggers text[];
  missing_roles text[];
begin
  -- Verify required database roles exist (fail closed)
  select coalesce(array_agg(r order by r), '{}') into missing_roles
  from unnest(array['anon', 'authenticated', 'service_role']) as r
  where not exists (select 1 from pg_roles where rolname = r);

  if array_length(missing_roles, 1) is not null then
    raise exception 'Preflight failed: required database role(s) missing: %', missing_roles;
  end if;

  -- Verify existing Avorria operational table
  if not exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'control_records' and table_type = 'BASE TABLE'
  ) then
    raise exception 'Preflight failed: expected Avorria base table public.control_records does not exist.';
  end if;

  -- Verify exact zero-argument signature and boolean return type of public.is_admin()
  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'is_admin'
      and p.pronargs = 0
      and pg_catalog.format_type(p.prorettype, null) = 'boolean'
  ) then
    raise exception 'Preflight failed: expected zero-argument boolean function public.is_admin() does not exist.';
  end if;

  -- Require ZERO pre-existing public.marketing_* relations (tables, views, matviews, sequences, etc.)
  select coalesce(array_agg(c.relname || ' (' || c.relkind::text || ')' order by c.relname), '{}')
  into colliding_relations
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname like 'marketing\_%' escape '\';

  if array_length(colliding_relations, 1) is not null then
    raise exception 'Preflight failed: initial install requires zero existing public.marketing_* relations. Found: %', colliding_relations;
  end if;

  -- Require ZERO pre-existing public.marketing_* functions or overloads
  select coalesce(array_agg(p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' order by p.proname), '{}')
  into colliding_functions
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like 'marketing\_%' escape '\';

  if array_length(colliding_functions, 1) is not null then
    raise exception 'Preflight failed: found pre-existing public.marketing_* functions: %', colliding_functions;
  end if;

  -- Require ZERO pre-existing trg_marketing_* triggers in public
  select coalesce(array_agg(t.tgname || ' on ' || c.relname order by t.tgname), '{}')
  into colliding_triggers
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and t.tgname like 'trg\_marketing\_%' escape '\';

  if array_length(colliding_triggers, 1) is not null then
    raise exception 'Preflight failed: found pre-existing trg_marketing_* triggers: %', colliding_triggers;
  end if;
end $$;

create function public.marketing_set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.marketing_set_updated_at() from public;

create function public.marketing_validate_job_transition()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if old.status = new.status then
    return new;
  end if;

  if (old.status = 'pending' and new.status in ('queued', 'running', 'cancelled'))
     or (old.status = 'queued' and new.status in ('running', 'cancelled'))
     or (old.status = 'running' and new.status in ('succeeded', 'failed', 'dead_letter', 'queued', 'cancelled'))
     or (old.status = 'failed' and new.status in ('queued', 'running', 'dead_letter', 'cancelled'))
     or (old.status = 'dead_letter' and new.status in ('queued', 'cancelled')) then
    return new;
  end if;

  raise exception 'Invalid marketing_jobs status transition: % -> %', old.status, new.status;
end;
$$;
revoke all on function public.marketing_validate_job_transition() from public;

-- =============================================================================
-- 1. SETTINGS, INTEGRATIONS, API USAGE & AUDIT (4 tables)
-- =============================================================================

create table public.marketing_settings (
  id uuid primary key default gen_random_uuid(),
  singleton_key text not null unique default 'default',
  business_name text not null default 'Avorria Performance Engineering',
  default_geography text not null default 'United Kingdom',
  commercial_focus text not null default 'Midlands',
  timezone text not null default 'Europe/London',
  currency text not null default 'GBP',
  default_reporting_period text not null default '30d',
  ai_model text not null default 'gpt-4.1',
  ai_reasoning_level text not null default 'medium',
  ai_research_instructions text not null default '',
  ai_max_execution_seconds integer not null default 120 check (ai_max_execution_seconds > 0),
  ai_max_daily_spend_pence integer not null default 500 check (ai_max_daily_spend_pence >= 0),
  ai_max_monthly_spend_pence integer not null default 5000 check (ai_max_monthly_spend_pence >= 0),
  ai_reservation_ttl_seconds integer not null default 300 check (ai_reservation_ttl_seconds >= 30),
  ai_require_approval_for_actions boolean not null default true,
  ai_data_permissions jsonb not null default '{"bookings":true,"enquiries":true,"competitors":true,"keywords":true,"industry":true}'::jsonb,
  opportunity_scoring_weights jsonb not null default '{"strategic_relevance":0.25,"commercial_potential":0.25,"evidence_confidence":0.20,"timing_urgency":0.15,"competitive_advantage":0.15}'::jsonb,
  data_retention_days integer not null default 730 check (data_retention_days >= 30),
  notification_preferences jsonb not null default '{"immediate_critical":true,"daily_digest":true,"weekly_summary":true}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.marketing_integrations (
  id uuid primary key default gen_random_uuid(),
  provider_key text not null unique,
  display_name text not null,
  category text not null,
  status text not null default 'not_configured' check (status in ('not_configured', 'configured_untested', 'connected', 'error', 'expired')),
  last_sync_at timestamptz,
  last_verified_at timestamptz,
  last_error text,
  permissions jsonb not null default '[]'::jsonb,
  provider_limitations text,
  config_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.marketing_api_usage (
  id uuid primary key default gen_random_uuid(),
  provider_key text not null,
  feature_area text not null,
  automation_id uuid,
  job_id uuid,
  model_name text,
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  request_count integer not null default 1 check (request_count >= 0),
  estimated_cost_pence integer not null default 0 check (estimated_cost_pence >= 0),
  reservation_status text not null default 'settled' check (reservation_status in ('reserved', 'settled', 'failed', 'expired_reconciled')),
  expires_at timestamptz,
  settled_at timestamptz,
  reconciled_at timestamptz,
  reconciliation_reason text,
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

create table public.marketing_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id text not null,
  actor_name text not null,
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- 2. COMPETITOR INTELLIGENCE (6 tables)
-- =============================================================================

create table public.marketing_competitor_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.marketing_competitors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  website text,
  description text,
  location text,
  target_market text,
  services_summary text,
  pricing_summary text,
  memberships_summary text,
  geographic_coverage text,
  positioning text,
  key_strengths text,
  weaknesses text,
  research_notes text,
  monitoring_active boolean not null default true,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.marketing_competitor_category_map (
  competitor_id uuid not null references public.marketing_competitors(id) on delete cascade,
  category_id uuid not null references public.marketing_competitor_categories(id) on delete cascade,
  primary key (competitor_id, category_id)
);

create table public.marketing_competitor_domains (
  id uuid primary key default gen_random_uuid(),
  competitor_id uuid not null references public.marketing_competitors(id) on delete cascade,
  url text not null,
  page_type text not null default 'homepage',
  check_frequency_hours integer not null default 24 check (check_frequency_hours >= 1),
  monitoring_active boolean not null default true,
  last_checked_at timestamptz,
  last_status_code integer,
  last_error text,
  created_at timestamptz not null default now(),
  unique (competitor_id, url),
  unique (competitor_id, id)
);

create table public.marketing_competitor_snapshots (
  id uuid primary key default gen_random_uuid(),
  competitor_id uuid not null references public.marketing_competitors(id) on delete cascade,
  domain_id uuid not null,
  content_hash text not null,
  normalised_text text not null,
  http_status integer,
  fetched_at timestamptz not null default now(),
  constraint fk_marketing_snapshots_domain_owner
    foreign key (competitor_id, domain_id)
    references public.marketing_competitor_domains(competitor_id, id)
    on delete cascade
);

create table public.marketing_competitor_changes (
  id uuid primary key default gen_random_uuid(),
  competitor_id uuid not null references public.marketing_competitors(id) on delete cascade,
  domain_id uuid,
  change_category text not null,
  previous_observation text,
  new_observation text not null,
  source_url text not null,
  evidence jsonb not null default '{}'::jsonb,
  ai_assessment text,
  commercial_significance text not null default 'medium' check (commercial_significance in ('low', 'medium', 'high', 'critical')),
  recommended_response text,
  detected_at timestamptz not null default now(),
  constraint fk_marketing_changes_domain_owner
    foreign key (competitor_id, domain_id)
    references public.marketing_competitor_domains(competitor_id, id)
    on delete set null (domain_id)
);

-- =============================================================================
-- 3. SEARCH & SEO INTELLIGENCE (4 tables)
-- =============================================================================

create table public.marketing_keyword_groups (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  created_at timestamptz not null default now()
);

create table public.marketing_keywords (
  id uuid primary key default gen_random_uuid(),
  keyword text not null,
  group_id uuid references public.marketing_keyword_groups(id) on delete set null,
  search_intent text check (search_intent in ('informational', 'commercial', 'transactional', 'navigational', 'local')),
  geographic_target text not null default 'UK',
  search_volume integer,
  volume_is_verified boolean not null default false,
  keyword_difficulty numeric(5,2),
  current_ranking integer,
  previous_ranking integer,
  target_url text,
  competitor_rankings jsonb not null default '{}'::jsonb,
  source_provider text not null default 'manual',
  tags text[] not null default '{}',
  notes text,
  last_checked_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (keyword, geographic_target)
);

create table public.marketing_keyword_snapshots (
  id uuid primary key default gen_random_uuid(),
  keyword_id uuid not null references public.marketing_keywords(id) on delete cascade,
  device text not null default 'desktop' check (device in ('desktop', 'mobile')),
  location text not null default 'UK',
  ranking_position integer,
  ranked_url text,
  search_volume integer,
  source_provider text not null,
  recorded_at timestamptz not null default now()
);

create table public.marketing_keyword_opportunities (
  id uuid primary key default gen_random_uuid(),
  keyword_id uuid references public.marketing_keywords(id) on delete set null,
  opportunity_type text not null check (opportunity_type in ('untargeted_keyword', 'competitor_gap', 'missing_landing_page', 'weak_page', 'cannibalisation', 'content_decay', 'internal_linking', 'emerging_demand')),
  title text not null,
  target_url text,
  competitor_urls text[] not null default '{}',
  evidence jsonb not null default '{}'::jsonb,
  content_brief_markdown text,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'completed', 'dismissed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =============================================================================
-- 4. SOCIAL INTELLIGENCE (3 tables)
-- =============================================================================

create table public.marketing_social_accounts (
  id uuid primary key default gen_random_uuid(),
  competitor_id uuid references public.marketing_competitors(id) on delete set null,
  is_own_account boolean not null default false,
  platform text not null check (platform in ('instagram', 'facebook', 'tiktok', 'youtube', 'linkedin', 'x', 'reddit')),
  profile_url text not null,
  username text not null,
  account_category text,
  provider_limitations text,
  monitoring_active boolean not null default true,
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (platform, profile_url)
);

create table public.marketing_social_posts (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.marketing_social_accounts(id) on delete cascade,
  external_post_id text,
  post_url text not null,
  published_at timestamptz,
  content_type text,
  caption text,
  hashtags text[] not null default '{}',
  likes_count integer check (likes_count is null or likes_count >= 0),
  comments_count integer check (comments_count is null or comments_count >= 0),
  views_count integer check (views_count is null or views_count >= 0),
  themes text[] not null default '{}',
  source_provider text not null,
  is_public_metric boolean not null default true,
  collected_at timestamptz not null default now(),
  unique (account_id, post_url)
);

create table public.marketing_social_snapshots (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.marketing_social_accounts(id) on delete cascade,
  followers_count integer check (followers_count is null or followers_count >= 0),
  posts_last_30d integer check (posts_last_30d is null or posts_last_30d >= 0),
  avg_public_engagement numeric(10,2) check (avg_public_engagement is null or avg_public_engagement >= 0),
  source_provider text not null,
  recorded_at timestamptz not null default now()
);

-- =============================================================================
-- 5. CYCLING INDUSTRY RADAR & EVENTS CALENDAR (6 tables)
-- =============================================================================

create table public.marketing_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  website_url text,
  rss_url text,
  source_type text not null check (source_type in ('rss', 'website', 'api', 'newsletter', 'manual')),
  monitoring_category text not null,
  frequency_minutes integer not null default 360 check (frequency_minutes >= 15),
  extraction_config jsonb not null default '{}'::jsonb,
  enabled boolean not null default true,
  last_success_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.marketing_source_runs (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.marketing_sources(id) on delete cascade,
  status text not null check (status in ('running', 'succeeded', 'failed')),
  items_found integer not null default 0,
  items_new integer not null default 0,
  error_message text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table public.marketing_articles (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references public.marketing_sources(id) on delete set null,
  headline text not null,
  canonical_url text not null unique,
  content_fingerprint text not null unique,
  category text not null,
  published_at timestamptz,
  discovered_at timestamptz not null default now(),
  extracted_summary text,
  geographic_relevance text,
  ai_insights text,
  commercial_relevance text not null default 'medium' check (commercial_relevance in ('low', 'medium', 'high', 'critical')),
  recommended_action text
);

create table public.marketing_article_entities (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.marketing_articles(id) on delete cascade,
  entity_name text not null,
  entity_type text not null default 'organisation',
  unique (article_id, entity_name, entity_type)
);

create table public.marketing_event_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  url text not null unique,
  source_type text not null default 'website',
  enabled boolean not null default true,
  last_checked_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.marketing_events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  organiser text,
  start_date date not null,
  end_date date,
  venue text,
  location text,
  latitude numeric(9,6),
  longitude numeric(9,6),
  event_category text not null,
  official_url text,
  registration_url text,
  status text not null default 'confirmed' check (status in ('announced', 'confirmed', 'postponed', 'cancelled', 'completed')),
  source_id uuid references public.marketing_event_sources(id) on delete set null,
  source_url text,
  last_verified_at timestamptz,
  relevance_to_avorria text,
  commercial_opportunity text,
  recommended_actions text,
  advance_alert_days integer not null default 30 check (advance_alert_days >= 0),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_marketing_events_dates check (end_date is null or end_date >= start_date)
);

-- =============================================================================
-- 6. BRAND MONITORING & AI SEARCH VISIBILITY (3 tables)
-- =============================================================================

create table public.marketing_brand_mentions (
  id uuid primary key default gen_random_uuid(),
  subject_name text not null,
  is_avorria boolean not null default true,
  source_name text not null,
  source_url text not null,
  snippet text not null,
  sentiment text not null default 'neutral' check (sentiment in ('positive', 'neutral', 'negative', 'mixed')),
  sentiment_confidence numeric(4,3) check (sentiment_confidence >= 0 and sentiment_confidence <= 1),
  mention_type text not null default 'web',
  published_at timestamptz,
  discovered_at timestamptz not null default now(),
  unique (subject_name, source_url)
);

create table public.marketing_ai_visibility_queries (
  id uuid primary key default gen_random_uuid(),
  query_text text not null unique,
  category text not null default 'general',
  geographic_focus text not null default 'UK',
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.marketing_ai_visibility_results (
  id uuid primary key default gen_random_uuid(),
  query_id uuid not null references public.marketing_ai_visibility_queries(id) on delete cascade,
  platform text not null,
  avorria_mentioned boolean not null default false,
  competitors_mentioned text[] not null default '{}',
  cited_domains text[] not null default '{}',
  cited_urls text[] not null default '{}',
  mention_context text,
  source_provider text not null,
  checked_at timestamptz not null default now()
);

-- =============================================================================
-- 7. CAMPAIGNS, ATTRIBUTION & CONTENT STUDIO (5 tables)
-- =============================================================================

create table public.marketing_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  objective text,
  target_audience text,
  budget_pence integer check (budget_pence >= 0),
  start_date date,
  end_date date,
  channels text[] not null default '{}',
  utm_campaign text unique,
  status text not null default 'draft' check (status in ('draft', 'active', 'paused', 'completed', 'archived')),
  associated_keywords text[] not null default '{}',
  associated_landing_pages text[] not null default '{}',
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_marketing_campaigns_dates check (end_date is null or start_date is null or end_date >= start_date)
);

create table public.marketing_campaign_snapshots (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references public.marketing_campaigns(id) on delete cascade,
  snapshot_date date not null,
  channel text not null default 'all',
  sessions integer not null default 0 check (sessions >= 0),
  organic_sessions integer not null default 0 check (organic_sessions >= 0),
  impressions integer not null default 0 check (impressions >= 0),
  clicks integer not null default 0 check (clicks >= 0),
  avg_position numeric(6,2) check (avg_position is null or avg_position >= 0),
  spend_pence integer not null default 0 check (spend_pence >= 0),
  enquiries_count integer not null default 0 check (enquiries_count >= 0),
  bookings_count integer not null default 0 check (bookings_count >= 0),
  attributed_revenue_pence integer not null default 0 check (attributed_revenue_pence >= 0),
  conversion_rate numeric(6,4) check (conversion_rate is null or (conversion_rate >= 0 and conversion_rate <= 1)),
  acquisition_cost_pence integer check (acquisition_cost_pence is null or acquisition_cost_pence >= 0),
  source_provider text not null,
  created_at timestamptz not null default now(),
  unique (campaign_id, snapshot_date, channel, source_provider)
);

create table public.marketing_landing_page_snapshots (
  id uuid primary key default gen_random_uuid(),
  page_path text not null,
  snapshot_date date not null,
  sessions integer not null default 0 check (sessions >= 0),
  organic_sessions integer not null default 0 check (organic_sessions >= 0),
  impressions integer not null default 0 check (impressions >= 0),
  clicks integer not null default 0 check (clicks >= 0),
  avg_position numeric(6,2) check (avg_position is null or avg_position >= 0),
  enquiries_count integer not null default 0 check (enquiries_count >= 0),
  bookings_count integer not null default 0 check (bookings_count >= 0),
  conversion_rate numeric(6,4) check (conversion_rate is null or (conversion_rate >= 0 and conversion_rate <= 1)),
  source_provider text not null,
  created_at timestamptz not null default now(),
  unique (page_path, snapshot_date, source_provider)
);

create table public.marketing_attribution_events (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references public.marketing_campaigns(id) on delete set null,
  utm_campaign text,
  utm_source text,
  utm_medium text,
  source_table text not null check (source_table in ('control_records', 'intake_requests', 'booking_requests', 'engineering_jobs', 'financial_ledger_entries')),
  source_record_id text not null,
  attribution_type text not null default 'unknown' check (attribution_type in ('direct', 'assisted', 'unattributed', 'unknown')),
  attributed_revenue_pence integer not null default 0,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (source_table, source_record_id)
);

create table public.marketing_content (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references public.marketing_campaigns(id) on delete set null,
  content_type text not null check (content_type in ('article', 'landing_page_brief', 'social_post', 'email_draft', 'industry_commentary', 'announcement', 'event_campaign', 'promotional_concept', 'outreach_draft', 'proposal_draft')),
  title text not null,
  body_markdown text not null,
  target_channel text,
  target_audience text,
  scheduled_for timestamptz,
  status text not null default 'draft' check (status in ('draft', 'in_review', 'approved', 'published', 'archived')),
  approved_at timestamptz,
  approved_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =============================================================================
-- 8. INTELLIGENCE PROVENANCE & COMMERCIAL OPPORTUNITIES (3 tables)
-- =============================================================================

create table public.marketing_evidence_items (
  id uuid primary key default gen_random_uuid(),
  source_organisation text not null,
  original_url text not null,
  source_reliability text not null default 'established_media' check (source_reliability in ('official', 'established_media', 'third_party_tool', 'unverified')),
  verification_status text not null default 'credible_reported' check (verification_status in ('confirmed_fact', 'credible_reported', 'ai_interpretation', 'unverified_hypothesis')),
  evidence_confidence numeric(4,3) not null default 0.500 check (evidence_confidence >= 0 and evidence_confidence <= 1),
  published_at timestamptz,
  discovered_at timestamptz not null default now(),
  collected_at timestamptz not null default now(),
  last_verified_at timestamptz,
  excerpt text not null,
  ai_interpretation text,
  raw_metadata jsonb not null default '{}'::jsonb,
  unique (original_url, excerpt)
);

create table public.marketing_opportunities (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text,
  organisation text not null,
  website text,
  country_of_origin text,
  industry text not null,
  product_category text,
  location text,
  opportunity_category text not null,
  discovery_source text not null,
  existing_uk_presence text,
  existing_distributors text,
  uk_expansion_evidence text,
  supporting_evidence jsonb not null default '{}'::jsonb,
  potential_service text,
  score_strategic_relevance integer check (score_strategic_relevance >= 0 and score_strategic_relevance <= 100),
  score_commercial_potential integer check (score_commercial_potential >= 0 and score_commercial_potential <= 100),
  score_evidence_confidence integer check (score_evidence_confidence >= 0 and score_evidence_confidence <= 100),
  score_timing_urgency integer check (score_timing_urgency >= 0 and score_timing_urgency <= 100),
  score_competitive_advantage integer check (score_competitive_advantage >= 0 and score_competitive_advantage <= 100),
  opportunity_score integer check (opportunity_score >= 0 and opportunity_score <= 100),
  priority_band text generated always as (
    case
      when opportunity_score >= 85 then 'critical'
      when opportunity_score >= 70 then 'high'
      when opportunity_score >= 45 then 'medium'
      else 'low'
    end
  ) stored,
  score_explanation jsonb not null default '{}'::jsonb,
  estimated_value_pence integer check (estimated_value_pence >= 0),
  estimated_revenue_min_pence integer check (estimated_revenue_min_pence >= 0),
  estimated_revenue_max_pence integer check (estimated_revenue_max_pence >= 0),
  potential_recurring_pence integer check (potential_recurring_pence >= 0),
  estimated_acquisition_cost_pence integer check (estimated_acquisition_cost_pence >= 0),
  is_financial_estimate boolean not null default true,
  strategic_relevance text not null default 'medium' check (strategic_relevance in ('low', 'medium', 'high', 'critical')),
  recommended_next_action text,
  next_follow_up_date date,
  status text not null default 'newly_discovered' check (status in (
    'newly_discovered', 'researching', 'qualified', 'recommended', 'owner_review_required',
    'approved', 'in_progress', 'contact_initiated', 'meeting_arranged',
    'won', 'lost', 'rejected', 'monitoring', 'archived'
  )),
  rejection_reason text,
  outcome_notes text,
  realised_value_pence integer check (realised_value_pence >= 0),
  decided_by text,
  decided_at timestamptz,
  research_history jsonb not null default '[]'::jsonb,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_marketing_opportunities_scoring_complete check (
    opportunity_score is null or (
      score_strategic_relevance is not null and
      score_commercial_potential is not null and
      score_evidence_confidence is not null and
      score_timing_urgency is not null and
      score_competitive_advantage is not null
    )
  ),
  constraint chk_marketing_opportunities_revenue_range check (
    estimated_revenue_min_pence is null or estimated_revenue_max_pence is null
    or estimated_revenue_min_pence <= estimated_revenue_max_pence
  )
);

create table public.marketing_intelligence_links (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid references public.marketing_opportunities(id) on delete cascade,
  evidence_id uuid references public.marketing_evidence_items(id) on delete cascade,
  article_id uuid references public.marketing_articles(id) on delete cascade,
  competitor_change_id uuid references public.marketing_competitor_changes(id) on delete cascade,
  event_id uuid references public.marketing_events(id) on delete cascade,
  keyword_opportunity_id uuid references public.marketing_keyword_opportunities(id) on delete cascade,
  correlation_note text,
  created_at timestamptz not null default now(),
  constraint chk_marketing_intelligence_links_single_target check (
    num_nonnulls(evidence_id, article_id, competitor_change_id, event_id, keyword_opportunity_id) = 1
  )
);

-- =============================================================================
-- 9. ALERTS, BACKGROUND JOBS, AUTOMATIONS & MORGAN AI (10 tables)
-- =============================================================================

create table public.marketing_alert_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  rule_type text not null,
  condition_config jsonb not null default '{}'::jsonb,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'critical')),
  delivery_mode text not null default 'immediate' check (delivery_mode in ('immediate', 'daily_digest', 'weekly_summary')),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.marketing_notifications (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid references public.marketing_alert_rules(id) on delete set null,
  opportunity_id uuid references public.marketing_opportunities(id) on delete set null,
  dedupe_key text,
  title text not null,
  body text not null,
  category text not null,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'critical')),
  source_url text,
  action_url text,
  read_at timestamptz,
  snoozed_until timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.marketing_automations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  trigger_type text not null default 'cron' check (trigger_type in ('cron', 'manual', 'event')),
  cron_expression text,
  autonomy_level text not null default '1_observe' check (autonomy_level in ('1_observe', '2_analyse', '3_recommend', '4_prepare', '5_execute_with_approval')),
  source_config jsonb not null default '{}'::jsonb,
  ai_instructions text,
  enabled boolean not null default false,
  locked_until timestamptz,
  lock_token text,
  last_run_at timestamptz,
  next_run_at timestamptz,
  last_status text check (last_status in ('idle', 'running', 'succeeded', 'failed', 'skipped_budget')),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.marketing_automation_runs (
  id uuid primary key default gen_random_uuid(),
  automation_id uuid not null references public.marketing_automations(id) on delete cascade,
  status text not null check (status in ('running', 'succeeded', 'failed', 'skipped_budget')),
  attempt integer not null default 1,
  items_processed integer not null default 0,
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table public.marketing_jobs (
  id uuid primary key default gen_random_uuid(),
  automation_id uuid references public.marketing_automations(id) on delete set null,
  job_type text not null,
  status text not null default 'pending' check (status in ('pending', 'queued', 'running', 'succeeded', 'failed', 'dead_letter', 'cancelled')),
  priority integer not null default 50 check (priority >= 1 and priority <= 100),
  scheduled_for timestamptz not null default now(),
  locked_until timestamptz,
  lock_token text,
  worker_id text,
  execution_generation bigint not null default 0 check (execution_generation >= 0),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 3 check (max_attempts >= 1),
  idempotency_key text unique,
  payload jsonb not null default '{}'::jsonb,
  result jsonb,
  failure_class text check (failure_class in ('transient', 'rate_limit', 'auth', 'permanent', 'budget_cap')),
  last_error text,
  started_at timestamptz,
  finished_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_marketing_jobs_attempt_bounds check (attempt_count <= max_attempts),
  constraint chk_marketing_jobs_running_lock check (
    (status = 'running' and locked_until is not null and lock_token is not null and worker_id is not null and started_at is not null)
    or (status <> 'running' and locked_until is null and lock_token is null and worker_id is null)
  ),
  constraint chk_marketing_jobs_completed_timestamps check (
    (status not in ('succeeded', 'dead_letter', 'cancelled') or finished_at is not null)
    and (started_at is null or finished_at is null or finished_at >= started_at)
  )
);

create table public.marketing_job_attempts (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.marketing_jobs(id) on delete cascade,
  attempt_number integer not null check (attempt_number >= 1),
  execution_generation bigint not null default 1 check (execution_generation >= 1),
  worker_id text not null default 'legacy',
  lock_token text not null default '',
  status text not null check (status in ('running', 'succeeded', 'failed')),
  failure_class text check (failure_class in ('transient', 'rate_limit', 'auth', 'permanent', 'budget_cap')),
  error_message text,
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (job_id, attempt_number)
);

create table public.marketing_ai_conversations (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'New Morgan Research',
  workflow_type text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.marketing_ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.marketing_ai_conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  structured_evidence jsonb not null default '{}'::jsonb,
  citations jsonb not null default '[]'::jsonb,
  suggested_followups text[] not null default '{}',
  openai_response_id text,
  created_at timestamptz not null default now()
);

create table public.marketing_reports (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  report_type text not null,
  period_start date,
  period_end date,
  summary_markdown text not null,
  evidence jsonb not null default '{}'::jsonb,
  citations jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table public.marketing_recommendations (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid references public.marketing_opportunities(id) on delete set null,
  title text not null,
  category text not null,
  summary text not null,
  recommended_action text not null,
  opportunity_score integer check (opportunity_score >= 0 and opportunity_score <= 100),
  confidence_level text not null default 'medium' check (confidence_level in ('low', 'medium', 'high')),
  supporting_evidence jsonb not null default '{}'::jsonb,
  related_entities jsonb not null default '[]'::jsonb,
  citations jsonb not null default '[]'::jsonb,
  owner_decision text not null default 'pending' check (owner_decision in ('pending', 'approved', 'rejected', 'deferred')),
  feedback_label text check (feedback_label in ('valuable', 'not_relevant', 'incorrect', 'already_known', 'worth_investigating', 'successfully_actioned')),
  owner_feedback text,
  action_taken text,
  outcome_summary text,
  outcome_recorded_at timestamptz,
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =============================================================================
-- 10. INDEXES
-- =============================================================================

create index idx_marketing_api_usage_occurred_at on public.marketing_api_usage (occurred_at desc);
create index idx_marketing_audit_logs_created_at on public.marketing_audit_logs (created_at desc);
create index idx_marketing_competitor_snapshots_domain_fetched on public.marketing_competitor_snapshots (domain_id, fetched_at desc);
create index idx_marketing_competitor_changes_detected on public.marketing_competitor_changes (competitor_id, detected_at desc);
create index idx_marketing_keyword_snapshots_kw_recorded on public.marketing_keyword_snapshots (keyword_id, recorded_at desc);
create index idx_marketing_articles_discovered on public.marketing_articles (discovered_at desc);
create index idx_marketing_events_start_date on public.marketing_events (start_date asc) where archived_at is null;
create index idx_marketing_notifications_unread on public.marketing_notifications (created_at desc) where read_at is null and archived_at is null;
create unique index idx_marketing_notifications_dedupe on public.marketing_notifications (dedupe_key) where dedupe_key is not null and archived_at is null;
create unique index idx_marketing_opportunities_dedupe on public.marketing_opportunities (dedupe_key) where dedupe_key is not null and archived_at is null;
create index idx_marketing_jobs_queue on public.marketing_jobs (status, priority desc, scheduled_for asc) where status in ('pending', 'queued', 'running');
create index idx_marketing_jobs_automation on public.marketing_jobs (automation_id);
create index idx_marketing_job_attempts_job on public.marketing_job_attempts (job_id, attempt_number);
create unique index idx_marketing_job_attempts_one_running on public.marketing_job_attempts (job_id) where status = 'running';
create index idx_marketing_intelligence_links_opp on public.marketing_intelligence_links (opportunity_id);
create index idx_marketing_attribution_campaign on public.marketing_attribution_events (campaign_id, occurred_at desc);
create index idx_marketing_campaign_snapshots_lookup on public.marketing_campaign_snapshots (campaign_id, snapshot_date desc);
create index idx_marketing_ai_messages_conv on public.marketing_ai_messages (conversation_id, created_at asc);
create index idx_marketing_recommendations_pending on public.marketing_recommendations (created_at desc) where owner_decision = 'pending';

-- =============================================================================
-- 11. UPDATED_AT & STATE TRANSITION TRIGGERS (STRICT INITIAL INSTALL)
-- =============================================================================

do $$
declare
  tbl text;
  trg_name text;
begin
  foreach tbl in array array[
    'marketing_settings', 'marketing_integrations', 'marketing_competitors',
    'marketing_keywords', 'marketing_keyword_opportunities', 'marketing_sources',
    'marketing_events', 'marketing_campaigns', 'marketing_content',
    'marketing_opportunities', 'marketing_alert_rules', 'marketing_automations',
    'marketing_jobs', 'marketing_ai_conversations', 'marketing_recommendations'
  ] loop
    trg_name := 'trg_' || tbl || '_updated_at';
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.marketing_set_updated_at();',
      trg_name, tbl
    );
  end loop;
end $$;

create trigger trg_marketing_jobs_state_transition
  before update of status on public.marketing_jobs
  for each row execute function public.marketing_validate_job_transition();

-- =============================================================================
-- 12. ROW LEVEL SECURITY (STRICT INITIAL INSTALL)
-- =============================================================================

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'marketing_settings', 'marketing_integrations', 'marketing_api_usage', 'marketing_audit_logs',
    'marketing_competitor_categories', 'marketing_competitors', 'marketing_competitor_category_map',
    'marketing_competitor_domains', 'marketing_competitor_snapshots', 'marketing_competitor_changes',
    'marketing_keyword_groups', 'marketing_keywords', 'marketing_keyword_snapshots', 'marketing_keyword_opportunities',
    'marketing_social_accounts', 'marketing_social_posts', 'marketing_social_snapshots',
    'marketing_sources', 'marketing_source_runs', 'marketing_articles', 'marketing_article_entities',
    'marketing_event_sources', 'marketing_events',
    'marketing_brand_mentions', 'marketing_ai_visibility_queries', 'marketing_ai_visibility_results',
    'marketing_campaigns', 'marketing_campaign_snapshots', 'marketing_landing_page_snapshots',
    'marketing_attribution_events', 'marketing_content',
    'marketing_evidence_items', 'marketing_opportunities', 'marketing_intelligence_links',
    'marketing_alert_rules', 'marketing_notifications', 'marketing_automations', 'marketing_automation_runs',
    'marketing_jobs', 'marketing_job_attempts',
    'marketing_ai_conversations', 'marketing_ai_messages', 'marketing_reports', 'marketing_recommendations'
  ] loop
    execute format('alter table public.%I enable row level security;', tbl);
    execute format(
      'create policy "Admins only" on public.%I for all using (public.is_admin()) with check (public.is_admin());',
      tbl
    );
  end loop;
end $$;

-- =============================================================================
-- 13. IDEMPOTENT INITIAL CONFIGURATION SEEDS
-- =============================================================================

insert into public.marketing_settings (singleton_key)
values ('default')
on conflict (singleton_key) do nothing;

insert into public.marketing_competitor_categories (slug, name, sort_order) values
  ('mobile-bicycle-servicing', 'Mobile bicycle servicing', 1),
  ('independent-workshops', 'Independent bicycle workshops', 2),
  ('premium-bike-retailers', 'Premium bike retailers', 3),
  ('mtb-specialists', 'MTB specialists', 4),
  ('ebike-specialists', 'E-bike specialists', 5),
  ('service-networks', 'Bicycle service networks', 6),
  ('fleet-maintenance', 'Fleet maintenance providers', 7),
  ('security-tracking', 'Bicycle security and tracking providers', 8),
  ('emerging-cycling', 'Emerging cycling businesses', 9),
  ('manufacturer-distribution-partnerships', 'Manufacturer & Distribution Partnerships', 10)
on conflict (slug) do nothing;

insert into public.marketing_keyword_groups (slug, name) values
  ('mobile-bike-servicing', 'Mobile bike servicing'),
  ('mobile-bicycle-mechanic', 'Mobile bicycle mechanic'),
  ('mountain-bike-servicing', 'Mountain bike servicing'),
  ('mtb-suspension-servicing', 'MTB suspension servicing'),
  ('bicycle-maintenance', 'Bicycle maintenance'),
  ('ebike-servicing', 'E-bike servicing'),
  ('ebike-diagnostics', 'E-bike diagnostics'),
  ('bicycle-tracking', 'Bicycle tracking'),
  ('bike-security', 'Bike security'),
  ('workplace-bike-servicing', 'Workplace bike servicing'),
  ('corporate-bicycle-maintenance', 'Corporate bicycle maintenance'),
  ('bicycle-fleet-servicing', 'Bicycle fleet servicing'),
  ('bicycle-memberships', 'Bicycle memberships'),
  ('local-bicycle-servicing', 'Local bicycle servicing')
on conflict (slug) do nothing;

insert into public.marketing_integrations (provider_key, display_name, category) values
  ('openai', 'OpenAI Responses API', 'ai'),
  ('google_analytics', 'Google Analytics 4', 'analytics'),
  ('google_search_console', 'Google Search Console', 'seo'),
  ('google_business_profile', 'Google Business Profile', 'local_seo'),
  ('semrush', 'Semrush API', 'seo'),
  ('ahrefs', 'Ahrefs API', 'seo'),
  ('meta', 'Meta (Instagram & Facebook)', 'social'),
  ('youtube', 'YouTube Data API', 'social'),
  ('tiktok', 'TikTok API', 'social'),
  ('x', 'X API', 'social'),
  ('reddit', 'Reddit API', 'social'),
  ('resend', 'Resend Email Alerts', 'notifications')
on conflict (provider_key) do nothing;

insert into public.marketing_automations (slug, name, description, cron_expression, autonomy_level, enabled) values
  ('competitor-website-monitoring', 'Daily competitor website monitoring', 'Checks monitored competitor URLs for normalised content hash changes.', '0 5 * * *', '1_observe', false),
  ('competitor-social-monitoring', 'Competitor social monitoring', 'Collects authorised public social activity from monitored competitor accounts.', '0 6 * * *', '1_observe', false),
  ('industry-news-collection', 'Daily cycling industry news collection', 'Polls configured RSS and industry sources and deduplicates articles.', '0 6 * * *', '1_observe', false),
  ('keyword-ranking-updates', 'Keyword ranking updates', 'Refreshes tracked keyword positions from connected SEO providers.', '0 4 * * *', '1_observe', false),
  ('weekly-keyword-discovery', 'Weekly keyword discovery', 'Identifies new keyword opportunities and content gaps.', '0 7 * * 1', '3_recommend', false),
  ('event-calendar-monitoring', 'Event calendar monitoring', 'Checks configured cycling event sources for new or updated events.', '0 7 * * 2', '2_analyse', false),
  ('manufacturer-announcements', 'Manufacturer announcement monitoring', 'Monitors manufacturer newsrooms and UK distribution opportunities.', '0 6 * * *', '2_analyse', false),
  ('brand-mention-monitoring', 'Brand mention monitoring', 'Tracks Avorria and key competitor mentions.', '0 7 * * *', '1_observe', false),
  ('daily-morgan-briefing', 'Daily Morgan briefing', 'Generates an evidence-backed daily intelligence summary.', '30 7 * * *', '3_recommend', false),
  ('weekly-marketing-performance', 'Weekly marketing performance report', 'Summarises traffic, search, enquiries, bookings, and attributed revenue.', '0 8 * * 1', '3_recommend', false),
  ('weekly-competitive-intelligence', 'Weekly competitive intelligence report', 'Summarises competitor changes and strategic implications.', '0 8 * * 5', '3_recommend', false),
  ('monthly-market-opportunity', 'Monthly market opportunity report', 'Identifies new commercial partnerships and fleet/corporate prospects.', '0 8 1 * *', '3_recommend', false)
on conflict (slug) do nothing;

-- =============================================================================
-- 14. AI BUDGET RESERVATION LIFECYCLE & FENCED JOB QUEUE FUNCTIONS
-- =============================================================================

create function public.marketing_reserve_ai_budget(
  p_provider_key text,
  p_feature_area text,
  p_model_name text,
  p_estimated_cost_pence integer,
  p_workflow_daily_cap_pence integer default null,
  p_is_essential boolean default false
)
returns table (allowed boolean, reservation_id uuid, expires_at timestamptz, reason text)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_daily_cap bigint;
  v_monthly_cap bigint;
  v_ttl_seconds integer;
  v_daily_spend bigint;
  v_monthly_spend bigint;
  v_workflow_spend bigint;
  v_res_id uuid;
  v_expires_at timestamptz;
  v_utc_day_start timestamptz := (date_trunc('day', now() at time zone 'utc') at time zone 'utc');
  v_utc_month_start timestamptz := (date_trunc('month', now() at time zone 'utc') at time zone 'utc');
begin
  if p_provider_key is null or btrim(p_provider_key) = '' then
    return query select false, null::uuid, null::timestamptz, 'Invalid provider_key.';
    return;
  end if;

  if p_feature_area is null or btrim(p_feature_area) = '' then
    return query select false, null::uuid, null::timestamptz, 'Invalid feature_area.';
    return;
  end if;

  if p_model_name is null or btrim(p_model_name) = '' then
    return query select false, null::uuid, null::timestamptz, 'Invalid model_name.';
    return;
  end if;

  if p_estimated_cost_pence is null or p_estimated_cost_pence < 0 then
    return query select false, null::uuid, null::timestamptz, 'Estimated cost must be a non-negative integer.';
    return;
  end if;

  if p_workflow_daily_cap_pence is not null and p_workflow_daily_cap_pence < 0 then
    return query select false, null::uuid, null::timestamptz, 'Workflow daily cap cannot be negative.';
    return;
  end if;

  if p_is_essential is null then
    return query select false, null::uuid, null::timestamptz, 'p_is_essential cannot be null.';
    return;
  end if;

  perform pg_advisory_xact_lock(hashtext('marketing_ai_budget'));

  select ai_max_daily_spend_pence::bigint, ai_max_monthly_spend_pence::bigint, ai_reservation_ttl_seconds
  into v_daily_cap, v_monthly_cap, v_ttl_seconds
  from public.marketing_settings
  where singleton_key = 'default';

  if not found then
    return query select false, null::uuid, null::timestamptz, 'Marketing settings unavailable; failing closed.';
    return;
  end if;

  select coalesce(sum(estimated_cost_pence), 0)::bigint into v_daily_spend
  from public.marketing_api_usage
  where reservation_status in ('reserved', 'settled')
    and occurred_at >= v_utc_day_start;

  select coalesce(sum(estimated_cost_pence), 0)::bigint into v_monthly_spend
  from public.marketing_api_usage
  where reservation_status in ('reserved', 'settled')
    and occurred_at >= v_utc_month_start;

  -- Global daily and monthly caps always apply, even for essential features
  if v_monthly_spend + p_estimated_cost_pence::bigint > v_monthly_cap then
    return query select false, null::uuid, null::timestamptz, 'Monthly AI spend cap reached.';
    return;
  end if;

  if v_daily_spend + p_estimated_cost_pence::bigint > v_daily_cap then
    return query select false, null::uuid, null::timestamptz, 'Daily AI spend cap reached.';
    return;
  end if;

  if not p_is_essential and p_workflow_daily_cap_pence is not null then
    select coalesce(sum(estimated_cost_pence), 0)::bigint into v_workflow_spend
    from public.marketing_api_usage
    where feature_area = btrim(p_feature_area)
      and reservation_status in ('reserved', 'settled')
      and occurred_at >= v_utc_day_start;

    if v_workflow_spend + p_estimated_cost_pence::bigint > p_workflow_daily_cap_pence::bigint then
      return query select false, null::uuid, null::timestamptz, 'Workflow daily budget cap reached.';
      return;
    end if;
  end if;

  v_expires_at := now() + make_interval(secs => v_ttl_seconds);

  insert into public.marketing_api_usage (
    provider_key, feature_area, model_name, request_count, estimated_cost_pence,
    reservation_status, expires_at, metadata
  ) values (
    btrim(p_provider_key), btrim(p_feature_area), btrim(p_model_name), 1, p_estimated_cost_pence,
    'reserved', v_expires_at, jsonb_build_object('reservation', true)
  )
  returning id into v_res_id;

  return query select true, v_res_id, v_expires_at, 'Reserved'::text;
end;
$$;

create function public.marketing_settle_ai_budget(
  p_reservation_id uuid,
  p_actual_cost_pence integer,
  p_input_tokens integer default 0,
  p_output_tokens integer default 0,
  p_outcome text default 'settled'
)
returns table (settled boolean, reason text)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_row public.marketing_api_usage%rowtype;
begin
  if p_reservation_id is null then
    return query select false, 'Invalid reservation_id.';
    return;
  end if;

  if p_outcome is null or p_outcome not in ('settled', 'failed') then
    return query select false, 'Outcome must be settled or failed.';
    return;
  end if;

  if p_actual_cost_pence is null or p_actual_cost_pence < 0 or p_input_tokens is null or p_input_tokens < 0 or p_output_tokens is null or p_output_tokens < 0 then
    return query select false, 'Cost and token counts must be non-negative.';
    return;
  end if;

  perform pg_advisory_xact_lock(hashtext('marketing_ai_budget'));

  select * into v_row
  from public.marketing_api_usage
  where id = p_reservation_id
  for update;

  if not found then
    return query select false, 'Reservation not found.';
    return;
  end if;

  if v_row.reservation_status <> 'reserved' then
    return query select false, format('Reservation already finalized with status: %s', v_row.reservation_status);
    return;
  end if;

  if v_row.expires_at is not null and v_row.expires_at < now() then
    return query select false, 'Reservation has expired and cannot be settled normally.';
    return;
  end if;

  if p_outcome = 'settled' then
    update public.marketing_api_usage
    set reservation_status = 'settled',
        estimated_cost_pence = p_actual_cost_pence,
        input_tokens = p_input_tokens,
        output_tokens = p_output_tokens,
        settled_at = now()
    where id = p_reservation_id;
  else
    update public.marketing_api_usage
    set reservation_status = 'failed',
        estimated_cost_pence = 0,
        input_tokens = 0,
        output_tokens = 0,
        settled_at = now(),
        metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('api_failed', true)
    where id = p_reservation_id;
  end if;

  return query select true, 'OK'::text;
end;
$$;

create function public.marketing_mark_ai_api_success(
  p_reservation_id uuid,
  p_actual_cost_pence integer default null,
  p_input_tokens integer default null,
  p_output_tokens integer default null,
  p_diagnostics jsonb default '{}'::jsonb
)
returns table (marked boolean, reason text)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_row public.marketing_api_usage%rowtype;
begin
  if p_reservation_id is null then
    return query select false, 'Invalid reservation_id.';
    return;
  end if;

  if (p_actual_cost_pence is not null and p_actual_cost_pence < 0)
     or (p_input_tokens is not null and p_input_tokens < 0)
     or (p_output_tokens is not null and p_output_tokens < 0) then
    return query select false, 'Diagnostic cost and token counts cannot be negative.';
    return;
  end if;

  if p_diagnostics is null or jsonb_typeof(p_diagnostics) <> 'object' then
    return query select false, 'Diagnostics must be a JSON object.';
    return;
  end if;

  perform pg_advisory_xact_lock(hashtext('marketing_ai_budget'));

  select * into v_row
  from public.marketing_api_usage
  where id = p_reservation_id
  for update;

  if not found then
    return query select false, 'Reservation not found.';
    return;
  end if;

  if v_row.reservation_status <> 'reserved' then
    return query select false, format('Reservation is not active (status: %s).', v_row.reservation_status);
    return;
  end if;

  -- Idempotent marker: preserves api_succeeded_at on repeated calls
  update public.marketing_api_usage
  set metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
    'api_succeeded', true,
    'api_succeeded_at', coalesce(metadata->>'api_succeeded_at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
    'diagnostic_actual_cost_pence', coalesce(p_actual_cost_pence, (metadata->>'diagnostic_actual_cost_pence')::integer),
    'diagnostic_input_tokens', coalesce(p_input_tokens, (metadata->>'diagnostic_input_tokens')::integer),
    'diagnostic_output_tokens', coalesce(p_output_tokens, (metadata->>'diagnostic_output_tokens')::integer),
    'diagnostics', p_diagnostics
  )
  where id = p_reservation_id;

  return query select true, 'Marked'::text;
end;
$$;

create function public.marketing_recover_ai_reservation(
  p_reservation_id uuid,
  p_actual_cost_pence integer,
  p_input_tokens integer default 0,
  p_output_tokens integer default 0,
  p_recovery_reason text default 'Recovered confirmed API success after failed settlement'
)
returns table (recovered boolean, reason text)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_row public.marketing_api_usage%rowtype;
begin
  if p_reservation_id is null then
    return query select false, 'Invalid reservation_id.';
    return;
  end if;

  if p_actual_cost_pence is null or p_actual_cost_pence < 0
     or p_input_tokens is null or p_input_tokens < 0
     or p_output_tokens is null or p_output_tokens < 0 then
    return query select false, 'Actual cost and token counts must be non-negative integers.';
    return;
  end if;

  if p_recovery_reason is null or btrim(p_recovery_reason) = '' or char_length(p_recovery_reason) > 500 then
    return query select false, 'Recovery reason must be a non-blank string up to 500 characters.';
    return;
  end if;

  perform pg_advisory_xact_lock(hashtext('marketing_ai_budget'));

  select * into v_row
  from public.marketing_api_usage
  where id = p_reservation_id
  for update;

  if not found then
    return query select false, 'Reservation not found.';
    return;
  end if;

  if v_row.reservation_status <> 'reserved' then
    return query select false, format('Reservation already finalized with status: %s', v_row.reservation_status);
    return;
  end if;

  if coalesce((v_row.metadata->>'api_succeeded')::boolean, false) is not true then
    return query select false, 'Cannot recover: verified api_succeeded marker is missing.';
    return;
  end if;

  if v_row.expires_at is not null and v_row.expires_at > now() then
    return query select false, 'Reservation has not expired; use normal settlement.';
    return;
  end if;

  update public.marketing_api_usage
  set reservation_status = 'settled',
      estimated_cost_pence = p_actual_cost_pence,
      input_tokens = p_input_tokens,
      output_tokens = p_output_tokens,
      settled_at = now(),
      reconciled_at = now(),
      reconciliation_reason = btrim(p_recovery_reason),
      metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('recovered', true)
  where id = p_reservation_id;

  return query select true, 'Recovered'::text;
end;
$$;

create function public.marketing_reconcile_expired_ai_reservations(
  p_grace_seconds integer default 60
)
returns table (reconciled_count integer, preserved_ambiguous_count integer, preserved_unknown_count integer)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_reconciled integer := 0;
  v_preserved_ambiguous integer := 0;
  v_preserved_unknown integer := 0;
begin
  if p_grace_seconds is null or p_grace_seconds < 0 then
    raise exception 'p_grace_seconds must be a non-negative integer.';
  end if;

  perform pg_advisory_xact_lock(hashtext('marketing_ai_budget'));

  -- Preserve reservations where external API call succeeded but settlement write failed
  select count(*)::integer into v_preserved_ambiguous
  from public.marketing_api_usage
  where reservation_status = 'reserved'
    and expires_at is not null
    and expires_at + make_interval(secs => p_grace_seconds) <= now()
    and coalesce((metadata->>'api_succeeded')::boolean, false) = true;

  -- Preserve unknown outcomes (neither api_succeeded nor api_failed confirmed) and record reason
  with unknown_rows as (
    update public.marketing_api_usage
    set metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
      'ambiguity_reason', 'Expired without confirmed API success or failure; preserved pending manual/owner reconciliation'
    )
    where reservation_status = 'reserved'
      and expires_at is not null
      and expires_at + make_interval(secs => p_grace_seconds) <= now()
      and coalesce((metadata->>'api_succeeded')::boolean, false) = false
      and coalesce((metadata->>'api_failed')::boolean, false) = false
    returning id
  )
  select count(*)::integer into v_preserved_unknown from unknown_rows;

  -- Only auto-reconcile confirmed API failures that expired before settlement
  with updated as (
    update public.marketing_api_usage
    set reservation_status = 'expired_reconciled',
        estimated_cost_pence = 0,
        reconciled_at = now(),
        reconciliation_reason = 'Expired past grace period with confirmed API failure'
    where reservation_status = 'reserved'
      and expires_at is not null
      and expires_at + make_interval(secs => p_grace_seconds) <= now()
      and coalesce((metadata->>'api_failed')::boolean, false) = true
    returning id
  )
  select count(*)::integer into v_reconciled from updated;

  return query select v_reconciled, v_preserved_ambiguous, v_preserved_unknown;
end;
$$;

create function public.marketing_claim_next_job(
  p_worker_id text,
  p_lease_seconds integer default 300
)
returns table (job_id uuid, job_type text, execution_generation bigint, attempt_number integer, lock_token text, payload jsonb)
language plpgsql
security invoker
set search_path = public
as $$
#variable_conflict use_column
declare
  v_job public.marketing_jobs%rowtype;
  v_token text := gen_random_uuid()::text;
begin
  if p_worker_id is null or btrim(p_worker_id) = '' then
    raise exception 'p_worker_id cannot be blank.';
  end if;
  if p_lease_seconds is null or p_lease_seconds < 10 then
    raise exception 'p_lease_seconds must be at least 10 seconds.';
  end if;

  update public.marketing_jobs
  set status = 'running',
      worker_id = btrim(p_worker_id),
      lock_token = v_token,
      locked_until = now() + make_interval(secs => p_lease_seconds),
      execution_generation = execution_generation + 1,
      attempt_count = attempt_count + 1,
      started_at = coalesce(started_at, now())
  where id = (
    select id from public.marketing_jobs
    where status in ('pending', 'queued')
      and scheduled_for <= now()
      and attempt_count < max_attempts
      and locked_until is null
    order by priority desc, scheduled_for asc
    limit 1
    for update skip locked
  )
  returning * into v_job;

  if not found then
    return;
  end if;

  insert into public.marketing_job_attempts (
    job_id, attempt_number, execution_generation, worker_id, lock_token, status
  ) values (
    v_job.id, v_job.attempt_count, v_job.execution_generation, v_job.worker_id, v_job.lock_token, 'running'
  );

  return query select v_job.id, v_job.job_type, v_job.execution_generation, v_job.attempt_count, v_job.lock_token, v_job.payload;
end;
$$;

create function public.marketing_complete_job(
  p_job_id uuid,
  p_worker_id text,
  p_lock_token text,
  p_execution_generation bigint,
  p_outcome text,
  p_failure_class text default null,
  p_error_message text default null,
  p_result jsonb default null,
  p_retry_delay_seconds integer default 300
)
returns table (accepted boolean, new_status text, reason text)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_job public.marketing_jobs%rowtype;
  v_next_status text;
begin
  if p_job_id is null then
    return query select false, null::text, 'p_job_id cannot be null.';
    return;
  end if;

  if p_worker_id is null or btrim(p_worker_id) = '' or char_length(p_worker_id) > 120 then
    return query select false, null::text, 'p_worker_id cannot be null, blank, or over 120 chars.';
    return;
  end if;

  if p_lock_token is null or btrim(p_lock_token) = '' or char_length(p_lock_token) > 120 then
    return query select false, null::text, 'p_lock_token cannot be null, blank, or over 120 chars.';
    return;
  end if;

  if p_execution_generation is null or p_execution_generation < 1 then
    return query select false, null::text, 'p_execution_generation must be a positive integer.';
    return;
  end if;

  if p_outcome is null or p_outcome not in ('succeeded', 'failed') then
    return query select false, null::text, 'Outcome must be succeeded or failed.';
    return;
  end if;

  if p_retry_delay_seconds is null or p_retry_delay_seconds <= 0 then
    return query select false, null::text, 'p_retry_delay_seconds must be a positive integer.';
    return;
  end if;

  if p_outcome = 'failed' and (p_failure_class is null or p_failure_class not in ('transient', 'rate_limit', 'auth', 'permanent', 'budget_cap')) then
    return query select false, null::text, 'Valid failure_class is required when outcome is failed.';
    return;
  end if;

  if p_error_message is not null and char_length(p_error_message) > 2000 then
    return query select false, null::text, 'p_error_message exceeds 2000 characters.';
    return;
  end if;

  if p_result is not null and jsonb_typeof(p_result) not in ('object', 'array') then
    return query select false, null::text, 'p_result must be a JSON object or array.';
    return;
  end if;

  select * into v_job
  from public.marketing_jobs
  where id = p_job_id
  for update;

  if not found then
    return query select false, null::text, 'Job not found.';
    return;
  end if;

  -- Fencing check: worker must own current active lease
  if v_job.status <> 'running'
     or v_job.worker_id is distinct from btrim(p_worker_id)
     or v_job.lock_token is distinct from p_lock_token
     or v_job.execution_generation <> p_execution_generation
     or v_job.locked_until < now() then
    return query select false, v_job.status, 'Fencing check failed: stale worker, expired lease, or generation mismatch.';
    return;
  end if;

  if p_outcome = 'succeeded' then
    v_next_status := 'succeeded';
    update public.marketing_jobs
    set status = v_next_status,
        locked_until = null,
        lock_token = null,
        worker_id = null,
        result = p_result,
        finished_at = now()
    where id = p_job_id;

    update public.marketing_job_attempts
    set status = 'succeeded',
        finished_at = now(),
        duration_ms = greatest(0, (extract(epoch from (now() - started_at)) * 1000)::integer)
    where job_id = p_job_id and attempt_number = v_job.attempt_count and status = 'running';
  else
    if p_failure_class in ('permanent', 'auth') or v_job.attempt_count >= v_job.max_attempts then
      v_next_status := 'dead_letter';
    else
      -- Retryable failure returns to queued with scheduled_for retry delay
      v_next_status := 'queued';
    end if;

    update public.marketing_jobs
    set status = v_next_status,
        locked_until = null,
        lock_token = null,
        worker_id = null,
        failure_class = p_failure_class,
        last_error = p_error_message,
        scheduled_for = case when v_next_status = 'queued' then now() + make_interval(secs => p_retry_delay_seconds) else scheduled_for end,
        finished_at = case when v_next_status = 'dead_letter' then now() else null end
    where id = p_job_id;

    update public.marketing_job_attempts
    set status = 'failed',
        failure_class = p_failure_class,
        error_message = p_error_message,
        finished_at = now(),
        duration_ms = greatest(0, (extract(epoch from (now() - started_at)) * 1000)::integer)
    where job_id = p_job_id and attempt_number = v_job.attempt_count and status = 'running';
  end if;

  return query select true, v_next_status, 'OK'::text;
end;
$$;

create function public.marketing_recover_expired_jobs()
returns table (recovered_count integer, dead_lettered_count integer)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_rec integer := 0;
  v_dlq integer := 0;
  r record;
begin
  for r in
    select id, attempt_count, max_attempts
    from public.marketing_jobs
    where status = 'running' and locked_until < now()
    for update skip locked
  loop
    update public.marketing_job_attempts
    set status = 'failed',
        failure_class = 'transient',
        error_message = 'Worker lease expired before completion',
        finished_at = now()
    where job_id = r.id and attempt_number = r.attempt_count and status = 'running';

    if r.attempt_count >= r.max_attempts then
      update public.marketing_jobs
      set status = 'dead_letter',
          locked_until = null,
          lock_token = null,
          worker_id = null,
          failure_class = 'transient',
          last_error = 'Worker lease expired; max attempts reached',
          finished_at = now()
      where id = r.id;
      v_dlq := v_dlq + 1;
    else
      update public.marketing_jobs
      set status = 'queued',
          locked_until = null,
          lock_token = null,
          worker_id = null,
          failure_class = 'transient',
          last_error = 'Worker lease expired; queued for retry'
      where id = r.id;
      v_rec := v_rec + 1;
    end if;
  end loop;

  return query select v_rec, v_dlq;
end;
$$;

-- Strict privilege boundaries: revoke from PUBLIC, anon, authenticated; grant ONLY to service_role (fail closed)
revoke all on function public.marketing_set_updated_at() from public, anon, authenticated;
revoke all on function public.marketing_validate_job_transition() from public, anon, authenticated;
revoke all on function public.marketing_reserve_ai_budget(text, text, text, integer, integer, boolean) from public, anon, authenticated;
revoke all on function public.marketing_settle_ai_budget(uuid, integer, integer, integer, text) from public, anon, authenticated;
revoke all on function public.marketing_mark_ai_api_success(uuid, integer, integer, integer, jsonb) from public, anon, authenticated;
revoke all on function public.marketing_recover_ai_reservation(uuid, integer, integer, integer, text) from public, anon, authenticated;
revoke all on function public.marketing_reconcile_expired_ai_reservations(integer) from public, anon, authenticated;
revoke all on function public.marketing_claim_next_job(text, integer) from public, anon, authenticated;
revoke all on function public.marketing_complete_job(uuid, text, text, bigint, text, text, text, jsonb, integer) from public, anon, authenticated;
revoke all on function public.marketing_recover_expired_jobs() from public, anon, authenticated;

grant execute on function public.marketing_set_updated_at() to service_role;
grant execute on function public.marketing_validate_job_transition() to service_role;
grant execute on function public.marketing_reserve_ai_budget(text, text, text, integer, integer, boolean) to service_role;
grant execute on function public.marketing_settle_ai_budget(uuid, integer, integer, integer, text) to service_role;
grant execute on function public.marketing_mark_ai_api_success(uuid, integer, integer, integer, jsonb) to service_role;
grant execute on function public.marketing_recover_ai_reservation(uuid, integer, integer, integer, text) to service_role;
grant execute on function public.marketing_reconcile_expired_ai_reservations(integer) to service_role;
grant execute on function public.marketing_claim_next_job(text, integer) to service_role;
grant execute on function public.marketing_complete_job(uuid, text, text, bigint, text, text, text, jsonb, integer) to service_role;
grant execute on function public.marketing_recover_expired_jobs() to service_role;

-- =============================================================================
-- 15. POST-CREATION VERIFICATION (TABLES, RLS, POLICIES, TRIGGERS, FUNCTIONS)
-- =============================================================================

do $$
declare
  tbl_count integer;
  rls_count integer;
  pol_count integer;
  trg_upd_count integer;
  trg_state_count integer;
  fn_count integer;
  fn_rec record;
begin
  select count(*) into tbl_count
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname like 'marketing\_%' escape '\' and c.relkind = 'r';
  if tbl_count <> 44 then
    raise exception 'Post-check failed: expected 44 marketing_* base tables, found %.', tbl_count;
  end if;

  select count(*) into rls_count
  from pg_tables
  where schemaname = 'public' and tablename like 'marketing\_%' escape '\' and rowsecurity = true;
  if rls_count <> 44 then
    raise exception 'Post-check failed: expected 44 RLS-enabled marketing_* tables, found %.', rls_count;
  end if;

  select count(*) into pol_count
  from pg_policies
  where schemaname = 'public'
    and tablename like 'marketing\_%' escape '\'
    and policyname = 'Admins only'
    and cmd = 'ALL'
    and permissive = 'PERMISSIVE'
    and 'public'::name = any(roles)
    and qual = 'is_admin()'
    and with_check = 'is_admin()';
  if pol_count <> 44 then
    raise exception 'Post-check failed: expected 44 verified "Admins only" policies, found %.', pol_count;
  end if;

  select count(*) into trg_upd_count
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and t.tgname like 'trg\_marketing\_%\_updated\_at' escape '\'
    and t.tgfoid = 'public.marketing_set_updated_at()'::regprocedure
    and t.tgenabled = 'O'
    and (t.tgtype & 1) = 1
    and (t.tgtype & 2) = 2
    and (t.tgtype & 16) = 16
    and t.tgqual is null;
  if trg_upd_count <> 15 then
    raise exception 'Post-check failed: expected 15 verified BEFORE UPDATE FOR EACH ROW triggers, found %.', trg_upd_count;
  end if;

  select count(*) into trg_state_count
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = 'marketing_jobs'
    and t.tgname = 'trg_marketing_jobs_state_transition'
    and t.tgfoid = 'public.marketing_validate_job_transition()'::regprocedure
    and t.tgenabled = 'O'
    and (t.tgtype & 1) = 1
    and (t.tgtype & 2) = 2
    and (t.tgtype & 16) = 16;
  if trg_state_count <> 1 then
    raise exception 'Post-check failed: marketing_jobs state transition trigger verification failed.';
  end if;

  select count(*) into fn_count
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname like 'marketing\_%' escape '\'
    and p.prosecdef = false
    and 'search_path=public' = any(p.proconfig);
  if fn_count <> 10 then
    raise exception 'Post-check failed: expected 10 SECURITY INVOKER functions with search_path=public, found %.', fn_count;
  end if;

  for fn_rec in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'marketing\_%' escape '\'
  loop
    if has_function_privilege('anon', fn_rec.sig, 'EXECUTE')
       or has_function_privilege('authenticated', fn_rec.sig, 'EXECUTE')
       or not has_function_privilege('service_role', fn_rec.sig, 'EXECUTE') then
      raise exception 'Post-check failed: unexpected EXECUTE privileges on %', fn_rec.sig;
    end if;
  end loop;
end $$;

commit;
