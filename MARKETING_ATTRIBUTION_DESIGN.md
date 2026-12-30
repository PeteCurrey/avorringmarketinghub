# AVORRIA MARKETING INTELLIGENCE — MARKETING ATTRIBUTION DESIGN

**Database Tables:** `marketing_campaigns`, `marketing_campaign_snapshots`, `marketing_landing_page_snapshots`, `marketing_attribution_events`  
**Authoritative Avorria Sources (Read-Only):** `control_records` (`jobs`, `clients`, `invoices`, `quotes`), `intake_requests`, `booking_requests`, `engineering_jobs`, `financial_ledger_entries`

---

## 1. Non-Duplication Principle

Customer PII, service bookings, and financial ledger entries remain **solely** in their existing Avorria Performance tables. `marketing_attribution_events` stores only:
- `source_table` + `source_record_id` (`UNIQUE (source_table, source_record_id)`)
- `campaign_id` (nullable FK to `marketing_campaigns`), `utm_campaign`, `utm_source`, `utm_medium`
- `attribution_type`: `'direct' | 'assisted' | 'unattributed' | 'unknown'`
- `attributed_revenue_pence`, `occurred_at`

Where attribution cannot be established from UTM parameters or session evidence, `attribution_type` is recorded explicitly as `'unknown'` or `'unattributed'`—never guessed.

## 2. Campaign & Landing Page Measurement

- `marketing_campaign_snapshots` tracks daily/periodic `sessions`, `organic_sessions`, `impressions`, `clicks`, `avg_position`, `spend_pence`, `enquiries_count`, `bookings_count`, `attributed_revenue_pence`, `conversion_rate`, and `acquisition_cost_pence`.
- `marketing_landing_page_snapshots` enables Morgan to detect **traffic without conversions**, **enquiries without bookings**, and **content decay** per landing page.
