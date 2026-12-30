# AVORRIA MARKETING INTELLIGENCE — MORGAN PROACTIVE INTELLIGENCE COMPATIBILITY REVIEW

**AI Engine:** OpenAI Responses API (`OPENAI_API_KEY`, server-side only)  
**Target:** Ensure the Phase 1 foundation accommodates the forthcoming Morgan Proactive Intelligence directive without schema rewrites.

---

## 1. Capability Coverage Matrix

| Proactive Intelligence Requirement | Supporting Tables & Architecture | Status |
| :--- | :--- | :---: |
| **Competitor intelligence** | `marketing_competitors`, `marketing_competitor_domains`, `marketing_competitor_snapshots`, `marketing_competitor_changes` | Covered |
| **Manufacturer research** | `marketing_sources` (`category = 'manufacturer_developments'`), `marketing_articles`, `marketing_article_entities`, `marketing_recommendations` | Covered |
| **Distribution & partnership opportunities** | `marketing_opportunities` (`opportunity_category`, `industry`, `supporting_evidence`, `opportunity_score`) | Covered |
| **Cycling events** | `marketing_event_sources`, `marketing_events` (with `relevance_to_avorria`, `commercial_opportunity`, `advance_alert_days`) | Covered |
| **Keyword trends** | `marketing_keywords`, `marketing_keyword_snapshots`, `marketing_keyword_opportunities` | Covered |
| **Social intelligence** | `marketing_social_accounts`, `marketing_social_posts`, `marketing_social_snapshots` | Covered |
| **Campaign performance** | `marketing_campaigns`, `marketing_content` + read-only attribution to `control_records` & `intake_requests` | Covered |
| **Cross-source correlation** | `marketing_recommendations.related_entities` + `supporting_evidence` linking articles, competitor changes, keywords & events | Covered (via `marketing_recommendations`) |
| **Opportunity scoring** | `opportunity_score` (`0–100`) on `marketing_opportunities` & `marketing_recommendations` | Covered (added in migration v2) |
| **Daily briefings & Weekly reports** | `marketing_reports` (`report_type`: `daily_briefing`, `weekly_strategy`, `weekly_competitive`, `monthly_opportunity`) + `citations` | Covered |
| **Recommendation feedback & Owner approval** | `marketing_recommendations` (`owner_decision`: `pending|approved|rejected|deferred`, `owner_feedback`, `decided_at`, `decided_by`) + `marketing_content` (`status = 'draft'` until approved) | Covered (added in migration v2) |

---

## 2. Architectural Safeguards

1. **Not Just a Chatbot:** Morgan operates in two modes:
   - **Proactive Background Analyst:** Triggered by Cloudflare Cron (`daily-morgan-briefing`, `weekly-competitive-intelligence`, `monthly-market-opportunity`, etc.), synthesising cross-source evidence into `marketing_reports`, `marketing_recommendations`, and `marketing_notifications`.
   - **Interactive Strategist (`/ask`):** Conversational interface (`marketing_ai_conversations`, `marketing_ai_messages`) using OpenAI Responses API with `web_search` and read-only Avorria context tools.
2. **Evidence Tiering:** Every Morgan output separates `verified_facts`, `third_party_estimates`, `ai_interpretation`, and `recommendations`, storing source URLs and timestamps.
3. **Human-in-the-Loop Gate:** Morgan never publishes content, contacts external organisations, or modifies pricing/bookings autonomously. All external or commercial actions require explicit owner approval in the UI (`marketing_recommendations.owner_decision` / `marketing_content.status`).
