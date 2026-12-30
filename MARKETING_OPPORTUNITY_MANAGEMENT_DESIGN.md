# AVORRIA MARKETING INTELLIGENCE — COMMERCIAL OPPORTUNITY MANAGEMENT DESIGN

**Database Tables:** `marketing_opportunities`, `marketing_intelligence_links`, `marketing_recommendations`

---

## 1. Weighted Opportunity Scoring (Directive 014 §12)

Every opportunity is scored on five 0–100 factors:

| Factor | Column | Weight |
| :--- | :--- | :---: |
| Strategic relevance | `score_strategic_relevance` | 25% |
| Commercial potential | `score_commercial_potential` | 25% |
| Evidence confidence | `score_evidence_confidence` | 20% |
| Timing & urgency | `score_timing_urgency` | 15% |
| Competitive advantage | `score_competitive_advantage` | 15% |

- `opportunity_score` = weighted sum (`0–100`), stored alongside `score_explanation` (`jsonb`) detailing the rationale for each factor.
- `priority_band` is a PostgreSQL `GENERATED ALWAYS AS ... STORED` column:
  - `85–100`: `critical`
  - `70–84`: `high`
  - `45–69`: `medium`
  - `0–44`: `low`

## 2. Deduplication & Financial Discipline

- `dedupe_key` (`UNIQUE WHERE dedupe_key IS NOT NULL AND archived_at IS NULL`) ensures multiple discoveries of the same organisation or manufacturer link to the existing opportunity via `marketing_intelligence_links` rather than creating duplicates.
- Financial fields (`estimated_revenue_min_pence`, `estimated_revenue_max_pence`, `potential_recurring_pence`, `estimated_acquisition_cost_pence`) are explicitly flagged `is_financial_estimate = true` to distinguish estimates from `realised_value_pence`.

## 3. Lifecycle & Manufacturer Partnerships

- Supports all 14 lifecycle statuses from Directive 014 §15 (`newly_discovered`, `researching`, `qualified`, `recommended`, `owner_review_required`, `approved`, `in_progress`, `contact_initiated`, `meeting_arranged`, `won`, `lost`, `rejected`, `monitoring`, `archived`).
- Dedicated manufacturer/distributor fields: `country_of_origin`, `product_category`, `existing_uk_presence`, `existing_distributors`, `uk_expansion_evidence`.
- Rejected opportunities store `rejection_reason`, `decided_by`, and `decided_at` so Morgan suppresses repeat recommendations unless material new evidence arrives.
