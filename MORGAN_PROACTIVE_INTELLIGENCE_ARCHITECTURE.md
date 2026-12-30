# MORGAN — PROACTIVE INTELLIGENCE & OPPORTUNITY ENGINE ARCHITECTURE

**Module:** `marketing.avorria.com` — Morgan AI (`Directive 014`)  
**AI Engine:** OpenAI Responses API (`OPENAI_API_KEY`, server-side only)

---

## 1. Two-Tier Execution Model (Deterministic First, AI Second)

Morgan separates inexpensive deterministic monitoring from OpenAI reasoning:
1. **Tier 1 — Deterministic Collectors (`marketing_jobs`):**
   - Fetch RSS/Atom feeds, normalise competitor HTML + compute SHA-256 hashes, poll GSC/GA4/SEO APIs, and check first-party Avorria conversion ratios.
   - Zero OpenAI tokens spent on unchanged pages or routine polling.
2. **Tier 2 — Morgan Proactive Analyst (`OpenAI Responses API`):**
   - Triggered **only** when Tier 1 detects a material change, anomaly, or scheduled synthesis window (`daily-morgan-briefing`, `weekly-strategic-review`, `monthly-market-opportunity`).
   - Uses `web_search` and read-only Avorria context functions to correlate signals across competitors, manufacturers, events, keywords, social, and campaign performance.
   - Outputs structured `marketing_evidence_items`, `marketing_opportunities`, `marketing_recommendations`, `marketing_reports`, and `marketing_notifications`.

## 2. Autonomy Levels & Owner Control

Every automation and Morgan workflow enforces a configured `autonomy_level`:
- `1_observe`: Collect & normalise data.
- `2_analyse`: Score, classify, and detect changes/trends.
- `3_recommend`: Generate prioritised recommendations and briefings.
- `4_prepare`: Draft content, outreach, or proposals (`status = 'draft'`).
- `5_execute_with_approval`: External actions permitted **only** after explicit owner approval (`owner_decision = 'approved'`).

Morgan is technically prevented from publishing content, spending ad budget, emailing prospects, or modifying Avorria prices/bookings.

## 3. Learning & Feedback Loop

Owner decisions (`valuable`, `not_relevant`, `incorrect`, `already_known`, `worth_investigating`, `successfully_actioned`) and `rejection_reason` are persisted on `marketing_recommendations` and `marketing_opportunities`. Future Morgan research prompts inject recent feedback summaries (without allowing prompt-level modification of core security rules) so Morgan suppresses rejected/low-value patterns unless material new evidence appears.
