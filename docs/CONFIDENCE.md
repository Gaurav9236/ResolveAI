# Confidence Calibration Formula

ResolveAI replaces hard-coded per-category confidences with a **deterministic calibrated score** computed inside `backend/src/pipeline/keywordExtract.js` (`computeCalibratedConfidence`).

## Formula

```text
score = 60                                  (base)
      + (strongKeywordMatch ? 15 : 0)       (strong domain keyword matched)
      + (exactIntentPhrase  ? 10 : 0)       (exact intent phrase matched)
      + (hasKbArticleMatch  ?  5 : 0)       (matched real KB article in kb.json)
      - (conflictingSignals * 20)           (per conflicting category signal)
      - (wordCount < 4      ? 15 : 0)       (very short / ambiguous text)

finalConfidence = clamp(round(score), 5, 98)
```

## Non-Negotiable Invariant

- **Missing required fields (`transaction_reference`, `student_id`, `error_message`, `application_reference`, `amount`) NEVER reduce confidence.**
- Confidence reflects **classification certainty only** — never ticket completeness.

## Examples

| Ticket Text | Base | Strong KW | Exact Intent | KB Match | Short (<4w) | Final Score | Decision |
|---|---|---|---|---|---|---|---|
| `"portal"` | `60` | `0` | `0` | `0` | `-15` | **`45`** | `< 75` → `general_review`, `needsHuman: true` |
| `"this portal is garbage"` | `60` | `0` | `0` | `0` | `0` | **`60`** | `< 75` → `general_review`, `needsHuman: true` |
| `"I was charged twice for tuition"` | `60` | `+15` | `+10` | `+5` | `0` | **`90`** | `≥ 75` → `BILL-02`, `billing_review` (missing ref does **not** lower score) |
| `"What is your refund policy?"` | `60` | `+15` | `+10` | `+5` | `0` | **`90`** | `≥ 75` → `BILL-02`, direct policy answer |
| `"I paid 5000 but portal shows 3000"` | `60` | `+15` | `+10` | `+5` | `0` | **`90`** | `≥ 75` → `BILL-04`, `billing_review` (`payment discrepancy`) |

## Multi-Intent Handling

When two distinct categories are clearly matched in the same ticket (e.g., duplicate payment + admit card not showing):
- Primary routing follows the **higher-risk category order**:
  `billing > account_access > examination > registration > scholarship > technical > academic > general`
- Secondary categories are returned in `secondaryIntents: [{ category, sourceId }]` and politely acknowledged in `suggestedReply` without claiming any action succeeded.
