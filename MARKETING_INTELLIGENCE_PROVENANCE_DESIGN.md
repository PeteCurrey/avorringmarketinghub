# AVORRIA MARKETING INTELLIGENCE — INTELLIGENCE PROVENANCE DESIGN

**Database Tables:** `marketing_evidence_items`, `marketing_intelligence_links`, `marketing_articles`, `marketing_competitor_changes`, `marketing_brand_mentions`

---

## 1. Provenance Ledger (`marketing_evidence_items`)

Every material intelligence finding, competitor observation, manufacturer expansion signal, and Morgan recommendation is anchored to one or more rows in `marketing_evidence_items`:

- **Source Attribution:** `source_organisation`, `original_url`, `source_reliability` (`official` | `established_media` | `third_party_tool` | `unverified`).
- **Epistemic Classification (`verification_status`):**
  1. `confirmed_fact` — Directly verified from an official primary source (e.g. manufacturer press release, Avorria booking/ledger record, verified HTML snapshot).
  2. `credible_reported` — Reported by an established cycling publication (e.g. BikeBiz, Pinkbike, Cycling Industry News).
  3. `ai_interpretation` — Morgan's analytical synthesis or strategic inference derived from underlying evidence.
  4. `unverified_hypothesis` — Early signal requiring further verification before commercial action.
- **Temporal Tracking:** `published_at`, `discovered_at`, `collected_at`, `last_verified_at`.
- **Deduplication:** `UNIQUE (original_url, excerpt)`.

## 2. Cross-Source Correlation (`marketing_intelligence_links`)

`marketing_intelligence_links` connects multiple independent signals (articles, competitor changes, events, keyword opportunities, and evidence items) to a single `marketing_opportunities` or `marketing_recommendations` record with a `correlation_note`. This prevents duplicate opportunity creation when multiple sources report the same development.
