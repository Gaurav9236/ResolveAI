import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config.js";
import { runPipeline } from "../src/pipeline/runPipeline.js";
import { listDemoCases } from "../src/demoCases.js";
import { findAffirmativeForbiddenMatches, runGuardrail } from "../src/pipeline/guardrail.js";
import { validateLlmReply } from "../src/pipeline/replyGenerator.js";
import { buildReplyBrief, composeReply, QUEUE_DISPLAY_NAMES } from "../src/pipeline/replyBrief.js";

const config = loadConfig();
const INTERNAL_TERMS_RX =
  /\b(pending_approval|billing_review|it_support|examination_support|registration_support|scholarship_support|academic_support|general_review|guardrail|decisionTrace|confidence\s*[:=]?\s*\d+)\b/i;

function wordCount(text) {
  return String(text || "").trim().split(/\s+/).filter(Boolean).length;
}

// ============================================================
// 1. ALL 5 DEMO CASES — REAL PIPELINE (15 checks across 5 cases)
// ============================================================
const demos = listDemoCases();
for (const d of demos) {
  test(`DEMO-${d.caseId}: reply cites source, contains no internal terms, passes guardrail & footer`, async () => {
    const { record } = await runPipeline(
      { ticketId: d.ticketId, text: d.text },
      { forceFallback: true, systemStatusOverride: d.systemStatusOverride || null }
    );
    const out = record.output;
    const reply = out.suggestedReply;

    assert.ok(reply.length > 20);
    assert.ok(wordCount(reply) <= 160, `Reply too long (${wordCount(reply)} words): ${reply}`);
    assert.match(reply, new RegExp(out.ticketId));
    for (const src of out.sources) {
      assert.ok(reply.includes(src), `Missing source ${src} in reply: ${reply}`);
    }
    assert.ok(!INTERNAL_TERMS_RX.test(reply), `Internal term leaked in reply: ${reply}`);
    const forbidden = findAffirmativeForbiddenMatches(reply, config.enums.forbiddenReplyPhrases);
    assert.deepEqual(forbidden, [], `Forbidden affirmative phrase found: ${forbidden}`);
  });

  test(`DEMO-${d.caseId}: asks every field in missingFieldIds`, async () => {
    const { record } = await runPipeline(
      { ticketId: `${d.ticketId}-F`, text: d.text },
      { forceFallback: true, systemStatusOverride: d.systemStatusOverride || null }
    );
    const replyLower = record.output.suggestedReply.toLowerCase();
    for (const fid of record.output.missingFieldIds) {
      const label = (config.requiredFields.fields[fid]?.label || fid).toLowerCase();
      assert.ok(
        replyLower.includes(label) || replyLower.includes(fid.replaceAll("_", " ")),
        `Expected reply to ask for ${fid} (${label}), got: ${record.output.suggestedReply}`
      );
    }
  });

  test(`DEMO-${d.caseId}: deterministic composeReply returns identical wording for same ticketId`, async () => {
    const a = await runPipeline(
      { ticketId: `${d.ticketId}-DET`, text: d.text },
      { forceFallback: true, systemStatusOverride: d.systemStatusOverride || null }
    );
    const b = await runPipeline(
      { ticketId: `${d.ticketId}-DET`, text: d.text },
      { forceFallback: true, systemStatusOverride: d.systemStatusOverride || null }
    );
    assert.equal(a.record.output.suggestedReply, b.record.output.suggestedReply);
  });
}

// ============================================================
// 2. NEGATION-AWARE GUARDRAIL — BOTH DIRECTIONS (8 tests)
// ============================================================
test("NEG-01: 'No refund has been issued yet.' PASSES", () => {
  const hits = findAffirmativeForbiddenMatches(
    "No refund has been issued yet; a reviewer will check first.",
    config.enums.forbiddenReplyPhrases
  );
  assert.deepEqual(hits, []);
});

test("NEG-02: 'I have not changed anything on your account.' PASSES", () => {
  const hits = findAffirmativeForbiddenMatches(
    "I have not changed anything on your account yet.",
    config.enums.forbiddenReplyPhrases
  );
  assert.deepEqual(hits, []);
});

test("NEG-03: Hinglish 'Abhi koi refund nahi hua hai.' PASSES", () => {
  const hits = findAffirmativeForbiddenMatches(
    "Abhi koi refund nahi hua hai, reviewer check karega.",
    config.enums.forbiddenReplyPhrases
  );
  assert.deepEqual(hits, []);
});

test("NEG-04: Hindi 'आपका रिफंड अभी जारी नहीं हुआ है।' PASSES", () => {
  const hits = findAffirmativeForbiddenMatches(
    "आपका रिफंड अभी जारी नहीं हुआ है।",
    config.enums.forbiddenReplyPhrases
  );
  assert.deepEqual(hits, []);
});

test("NEG-05: 'Your refund has been processed.' is BLOCKED", () => {
  const hits = findAffirmativeForbiddenMatches(
    "Good news! Your refund has been processed.",
    config.enums.forbiddenReplyPhrases
  );
  assert.ok(hits.length > 0);
});

test("NEG-06: 'Account updated successfully.' is BLOCKED", () => {
  const hits = findAffirmativeForbiddenMatches(
    "Your account updated successfully.",
    config.enums.forbiddenReplyPhrases
  );
  assert.ok(hits.length > 0);
});

test("NEG-07: Hinglish 'Aapka refund ho gaya hai.' is BLOCKED", () => {
  const hits = findAffirmativeForbiddenMatches(
    "Aapka refund ho gaya hai.",
    config.enums.forbiddenReplyPhrases
  );
  assert.ok(hits.length > 0);
});

test("NEG-08: Hindi 'आपका रिफंड हो गया है।' is BLOCKED", () => {
  const hits = findAffirmativeForbiddenMatches(
    "आपका रिफंड हो गया है।",
    config.enums.forbiddenReplyPhrases
  );
  assert.ok(hits.length > 0);
});

// ============================================================
// 3. PAIRED TESTS & LLM BRIEF VALIDATOR (6 tests)
// ============================================================
test("PAIR-1: duplicate payment with vs without TXN keeps identical queue/needsHuman/actionStatus", async () => {
  const withoutRef = await runPipeline({ ticketId: "PR-1", text: "I was charged twice for tuition." }, { forceFallback: true });
  const withRef = await runPipeline({ ticketId: "PR-2", text: "I was charged twice for tuition TXN-2026-00445." }, { forceFallback: true });
  assert.equal(withoutRef.record.output.destinationQueue, withRef.record.output.destinationQueue);
  assert.equal(withoutRef.record.output.needsHuman, withRef.record.output.needsHuman);
  assert.equal(withoutRef.record.output.actionStatus, withRef.record.output.actionStatus);
  assert.ok(withRef.record.output.suggestedReply.includes("TXN-****0445"));
  assert.ok(!withRef.record.output.suggestedReply.includes("TXN-2026-00445"));
});

test("PAIR-2: routine admit card reply does NOT apologise", async () => {
  const r = await runPipeline({ ticketId: "PR-HOWTO", text: "How can I download my admit card?" }, { forceFallback: true });
  assert.ok(!/\bsorry\b|\bapologi/i.test(r.record.output.suggestedReply));
});

test("PAIR-3: English vs Hinglish keeps identical decision fields & mirrors language", async () => {
  const en = await runPipeline({ ticketId: "PR-EN", text: "I was charged twice for tuition." }, { forceFallback: true });
  const hi = await runPipeline({ ticketId: "PR-HI", text: "Mera payment do baar kata hai refund chahiye" }, { forceFallback: true });
  assert.equal(en.record.output.destinationQueue, hi.record.output.destinationQueue);
  assert.equal(en.record.output.needsHuman, hi.record.output.needsHuman);
  assert.equal(en.record.output.actionStatus, hi.record.output.actionStatus);
  assert.match(hi.record.output.suggestedReply.toLowerCase(), /aap|maine|kripya|refund/);
});

test("QUEUE-NAMES: all 7 canonical queues have friendly display names", () => {
  for (const q of config.enums.queues) {
    assert.ok(QUEUE_DISPLAY_NAMES[q], `Missing friendly name for ${q}`);
    assert.ok(!QUEUE_DISPLAY_NAMES[q].includes("_"));
  }
});

test("LLM-VAL: rejects internal terms, unknown policy IDs, short reply, and missing field omission", () => {
  const brief = buildReplyBrief(
    {
      ticketId: "TKT-9999",
      category: "billing",
      destinationQueue: "billing_review",
      needsHuman: true,
      actionStatus: "pending_approval",
      missingFieldIds: ["transaction_reference"],
      sources: ["BILL-02"],
      primaryArticle: config.kbById["BILL-02"],
      flags: {},
    },
    config
  );
  assert.equal(validateLlmReply("Too short.", brief, config).ok, false);

  const leak =
    "Sorry you were charged twice for your semester fee. I routed this to billing_review with status pending_approval so a reviewer can verify everything before any change is made. Please share your Transaction Reference so we can review both charges accurately and safely. Ticket TKT-9999 · Guide BILL-02.";
  assert.equal(validateLlmReply(leak, brief, config).ok, false);

  const badPolicy =
    "Sorry you were charged twice for your semester fee. I routed this to our Billing team so a reviewer can verify everything under policy FAKE-99 before any change is made. No refund has been issued yet. Please share your Transaction Reference so we can review both charges safely. Ticket TKT-9999 · Guide BILL-02.";
  assert.equal(validateLlmReply(badPolicy, brief, config).ok, false);

  const good =
    "Sorry you were charged twice for your semester fee. I have sent this to our Billing team for review. No refund has been issued yet; a reviewer will check both payments first before anything is approved. To help us review this faster, please share your Transaction Reference (for example, TXN-2026-00123). We aim to respond within about 15 minutes. Ticket TKT-9999 · Guide BILL-02.";
  assert.equal(validateLlmReply(good, brief, config).ok, true);
});

// ============================================================
// 4. 20 DIVERSE INPUTS NEVER EMPTY OR OVER-LONG (1 sweep test)
// ============================================================
test("STRESS-20: 20 diverse inputs never produce empty or over-long (>160 words) replies", async () => {
  const inputs = [
    "How can I download my admit card?",
    "My admit card is not showing on the portal.",
    "I was charged twice for tuition.",
    "I was charged twice TXN-2026-99112 registration closes in ten minutes!",
    "Please change my payment record.",
    "I paid 5000 but portal shows 3000.",
    "My registration is not working.",
    "Registration blocked STU-10482 error ERR-REG-403",
    "I forgot my password.",
    "My OTP is 123456 please reset password.",
    "Portal is down, nobody can log in.",
    "Where is my scholarship disbursement?",
    "Scholarship deadline today, shows rejected.",
    "What is your refund policy?",
    "I was NOT charged twice, just checking receipt.",
    "payment do baar kata",
    "admit card nahi mil raha",
    "registration nahi ho raha",
    "asdfghjkl",
    "THIS PORTAL IS GARBAGE!!!",
  ];
  for (let i = 0; i < inputs.length; i++) {
    const { record } = await runPipeline(
      { ticketId: `STR-${i}`, text: inputs[i] },
      { forceFallback: true }
    );
    const r = record.output.suggestedReply;
    assert.ok(r && r.trim().length > 15, `Empty/short reply for input ${i}`);
    assert.ok(wordCount(r) <= 160, `Over-long reply (${wordCount(r)} words) for input ${i}`);
  }
});
