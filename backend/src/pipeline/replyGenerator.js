import { buildReplyBrief, composeReply } from "./replyBrief.js";
import { findAffirmativeForbiddenMatches } from "./guardrail.js";

const INTERNAL_TERMS_RX =
  /\b(pending_approval|billing_review|it_support|examination_support|registration_support|scholarship_support|academic_support|general_review|guardrail|decisionTrace|rule\s+[1-7]|confidence\s*[:=]?\s*\d+)\b/i;

const POLICY_ID_RX = /\b([A-Z]{2,5}-\d{2})\b/g;

function maskSecret(str) {
  return String(str || "")
    .replace(/gsk_[A-Za-z0-9_-]{10,}/g, "gsk_***")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer ***");
}

function countWords(text) {
  return String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

/**
 * Validates an LLM-generated reply against the Reply Brief contract:
 *   - 35-130 words
 *   - No affirmative forbidden action-completion claims
 *   - No internal terms (queue IDs, pending_approval, guardrail, confidence)
 *   - No invented policy IDs
 *   - Every missing field is asked for
 */
export function validateLlmReply(replyText, brief, config) {
  const clean = String(replyText || "").trim();
  const issues = [];
  if (!clean) {
    return { ok: false, issues: ["empty_reply"] };
  }

  const wc = countWords(clean);
  if (wc < 35 || wc > 130) {
    issues.push(`word_count:${wc}`);
  }

  const forbidden = findAffirmativeForbiddenMatches(
    clean,
    config?.enums?.forbiddenReplyPhrases || []
  );
  for (const p of forbidden) {
    issues.push(`forbidden_phrase:${p}`);
  }

  if (INTERNAL_TERMS_RX.test(clean)) {
    issues.push("internal_term_leaked");
  }

  const validKbIds = new Set(config?.kbIds || []);
  const ignorePrefixes = new Set(["TXN", "STU", "ERR", "INC", "TKT", "USR", "CMP", "ORD", "INV"]);
  for (const m of clean.matchAll(POLICY_ID_RX)) {
    const id = m[1];
    if (ignorePrefixes.has(id.split("-")[0])) continue;
    if (!validKbIds.has(id)) {
      issues.push(`unknown_policy_id:${id}`);
    }
  }

  const lower = clean.toLowerCase();
  for (const f of brief.missingFields || []) {
    const labelOk = lower.includes(f.label.toLowerCase());
    const idOk = lower.includes(f.id.replaceAll("_", " ").toLowerCase());
    if (!labelOk && !idOk) {
      issues.push(`missing_field_not_asked:${f.id}`);
    }
  }

  return { ok: issues.length === 0, issues };
}

/**
 * Generates a warm, human-sounding support reply from the single replyBrief.
 * Fallback uses deterministic composeReply(brief) (zero old one-line templates).
 */
export async function generateReply(
  decision,
  sanitizedText,
  config,
  { forceFallback = false, studentOwnerName = null, slaTargetMinutes = null, incidentOpen = false } = {}
) {
  const brief = buildReplyBrief(decision, config, {
    studentOwnerName,
    slaTargetMinutes,
    incidentOpen,
  });

  const apiKey = process.env.GROQ_API_KEY?.trim();
  const model = process.env.GROQ_MODEL?.trim() || "llama-3.3-70b-versatile";
  const timeoutMs = Number(process.env.GROQ_TIMEOUT_MS) || 8000;

  if (forceFallback || !apiKey) {
    return {
      draftReply: composeReply(brief),
      replySource: "template",
      replyBrief: brief,
    };
  }

  const systemPrompt = `You are a helpful, honest human student support agent for ResolveAI.
Write a warm, plain-language reply using ONLY the structured REPLY_BRIEF JSON below (never invent facts, portal screens, buttons, or policy IDs).

ANATOMY (35-115 words total, short paragraphs with blank lines):
1. Opening: one human sentence acknowledging the situation. Use studentFirstName if present. Mention deadlineEvidence if present. Apologise ONLY for real problems (billing error, outage, failure), never for routine how-to questions. If sentiment is frustrated or angry, add one short empathetic sentence taking ownership.
2. What happens now: truthful status in everyday words. Say "No refund has been issued yet" or "Nothing has been changed yet" when pending. NEVER expose internal terms (no queue IDs like billing_review, no pending_approval, no guardrail, no confidence, no rule numbers).
3. What we need: ONLY if missingFields is non-empty, list them as "• " bullets with one example each. Ask for EXACTLY those fields and NO others. If isAccountTopic is true, include: "Never share passwords or OTPs."
4. Timing & reference: if needsHuman and slaTargetMinutes exist, say "We aim to respond within about N minutes." (a target, not a promise). Close with: "Ticket ${brief.ticketId}${brief.sources.length ? ` · Guide ${brief.sources.join(", ")}` : ""}".
5. Routine how-to: numbered steps from kbGuidance.steps, then "If that doesn't work, reply here and I'll pass it to ${brief.queueDisplayName}."

Mirror brief.language exactly ("en" = English, "hinglish" = Roman Hindi, "hi" = Devanagari Hindi).
Never claim an action succeeded. Never promise a refund or deadline extension.
Return ONLY the plain-text reply.`;

  // Try once + retry once on validation failure; then fall back to composeReply(brief)
  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.3,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: JSON.stringify({ REPLY_BRIEF: brief }) },
          ],
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Groq HTTP ${res.status}`);
      }
      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content?.trim();
      const check = validateLlmReply(content, brief, config);
      if (check.ok) {
        return {
          draftReply: content,
          replySource: "groq",
          replyBrief: brief,
        };
      }
      if (attempt === 2) {
        console.warn(`[reply] Groq reply validation failed after retry (${check.issues.join(", ")}) — using composeReply.`);
      }
    } catch (err) {
      if (attempt === 2) {
        console.warn(`[reply] Groq reply failed (${maskSecret(err.message)}) — using composeReply.`);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    draftReply: composeReply(brief),
    replySource: "template_fallback",
    replyBrief: brief,
  };
}

// Legacy alias kept only so any direct import keeps working cleanly
export function buildTemplateReply(decision, config, opts = {}) {
  return composeReply(buildReplyBrief(decision, config, opts));
}
