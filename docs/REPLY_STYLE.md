# ResolveAI Reply Style Guide

Every `suggestedReply` is generated from a single **`replyBrief`** ([`backend/src/pipeline/replyBrief.js`](../backend/src/pipeline/replyBrief.js)) in both **LLM mode** (Groq, `temperature: 0.3`, validated with 1 retry) and **fallback mode** (deterministic `composeReply(brief)` with stable `ticketId`-hashed wording variants).

## Reply Anatomy (~110 words max, short paragraphs)
1. **Opening:** One human sentence acknowledging the situation. Uses the student's first name when known. Mentions a time-sensitive deadline when `deadlineEvidence` exists. Apologises **only** for real problems (billing error, outage, failure), **never** for a routine how-to question. Adds one empathetic ownership line when sentiment is `frustrated`/`angry`.
2. **What happens now:** Truthful status in everyday language. **Never** exposes internal terms (`billing_review`, `pending_approval`, `guardrail`, `decisionTrace`, `confidence`, rule numbers).
3. **What we need:** Shown **only** when `missingFieldIds` is non-empty. `• ` bullets with one concrete example each, asking for **exactly** the missing fields. Account topics add: *"Never share passwords, OTPs, or verification codes."*
4. **Timing & reference:** When `needsHuman` and `slaTargetMinutes` exist, states *"We aim to respond within about N minutes."* (a target, never a promise). Closes with `Ticket <ID> · Guide <SOURCE_IDS>`.
5. **Routine how-to:** Numbered steps from `studentGuidance` in [`shared/config/kb.json`](../shared/config/kb.json), followed by *"If that doesn't work, reply here and I'll pass it to <queue>."*

## Negation-Aware Guardrail
[`backend/src/pipeline/guardrail.js`](../backend/src/pipeline/guardrail.js) checks forbidden phrases across **English, Hinglish, and Hindi** with negation awareness:
- **Allowed (truthful):** `"No refund has been issued yet."`, `"I have not changed anything."`, `"Abhi koi refund nahi hua hai."`, `"आपका रिफंड अभी जारी नहीं हुआ है।"`
- **Blocked (false completion claim):** `"Your refund has been processed."`, `"Account updated successfully."`, `"Aapka refund ho gaya hai."`, `"आपका रिफंड हो गया है।"`

## Friendly Queue Display Names
| Queue ID | Display Name |
|---|---|
| `billing_review` | Billing team |
| `it_support` | IT Support |
| `examination_support` | Examination Support |
| `registration_support` | Registration Support |
| `scholarship_support` | Scholarship Support |
| `academic_support` | Academic Support |
| `general_review` | Support team |

---

## Actual Verified Replies — All 5 Demo Cases

### Demo 1 — Admit Card How-To (`EXAM-01`)
```text
You can download your admit card straight from the student portal:

1. Open the student portal and go to the Exam section.
2. Download your admit card there.

If that doesn't work, reply here and I'll pass it to Examination Support.

Ticket DEMO-1 · Guide EXAM-01
```

### Demo 2 — Portal Outage (`TECH-01`)
```text
I'm sorry for the trouble logging in — our system status confirms a wider portal outage.

I've linked your ticket to our active incident with IT Support, so you don't need to send any extra details right now.

Ticket DEMO-2 · Guide TECH-01
```

### Demo 3 — Registration Issue Missing Fields (`REG-01`)
```text
Sorry your registration isn't going through. Let's get this to Registration Support quickly.

To help us check this faster, please reply with:
• Student ID (for example, STU-10482)
• Error Message (for example, Hold active: prerequisite not met (ERR-REG-403))

Ticket DEMO-3 · Guide REG-01
```

### Demo 4 — Duplicate Payment + Deadline (`BILL-02`, Critical)
```text
Sorry you were charged twice. I see this is time-sensitive (in ten minutes).

I've sent this to our Billing team and marked it urgent. No refund has been issued yet; a reviewer will check the payments first.

To help us check this faster, please reply with:
• Transaction Reference (for example, TXN-2026-00123)

Ticket DEMO-4 · Guide BILL-02
```

### Demo 5 — Payment Record Correction (`BILL-03`, Team-Authored)
```text
I can help get this payment record correction looked at.

I've sent your request to our Billing team. Because record corrections are sensitive, nothing has been changed yet — a reviewer will complete identity and document verification first.

To help us check this faster, please reply with:
• Student ID (for example, STU-10482)
• Transaction Reference (for example, TXN-2026-00123)

Ticket DEMO-5 · Guide BILL-03
```
