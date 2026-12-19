import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config.js";
import { runPipeline } from "../src/pipeline/runPipeline.js";
import { keywordExtract } from "../src/pipeline/keywordExtract.js";

const config = loadConfig();

test("2(a) Negation: 'I was NOT charged twice, just checking my receipt' does not trigger duplicate_payment", async () => {
  const { record } = await runPipeline(
    { text: "I was NOT charged twice, just checking my receipt" },
    { forceFallback: true }
  );
  assert.notEqual(record.output.proposedAction, "Refund Review");
  assert.notEqual(record.output.actionStatus, "pending_approval");
});

test("2(a) Negation (Hinglish): 'payment do baar nahi kata' does not trigger duplicate_payment", async () => {
  const { record } = await runPipeline(
    { text: "payment do baar nahi kata, bas receipt chahiye" },
    { forceFallback: true }
  );
  assert.notEqual(record.output.proposedAction, "Refund Review");
  assert.notEqual(record.output.actionStatus, "pending_approval");
});

test("2(b) Policy question: 'What is your refund policy?' answers directly without human review", async () => {
  const ext = keywordExtract("What is your refund policy?", config);
  assert.equal(ext.intent, "policy_question");

  const { record } = await runPipeline(
    { text: "What is your refund policy?" },
    { forceFallback: true }
  );
  assert.deepEqual(record.output.sources, ["BILL-02"]);
  assert.equal(record.output.needsHuman, false);
  assert.equal(record.output.proposedAction, null);
  assert.equal(record.output.actionStatus, "none");
});

test("2(b) Policy question: 'how long does a refund take' answers directly without human review", async () => {
  const { record } = await runPipeline(
    { text: "how long does a refund take" },
    { forceFallback: true }
  );
  assert.deepEqual(record.output.sources, ["BILL-02"]);
  assert.equal(record.output.needsHuman, false);
  assert.equal(record.output.proposedAction, null);
  assert.equal(record.output.actionStatus, "none");
});

test("2(c) Amount mismatch: 'I paid 5000 but portal shows 3000' escalates as payment discrepancy (BILL-04)", async () => {
  const { record } = await runPipeline(
    { text: "I paid 5000 but portal shows 3000" },
    { forceFallback: true }
  );
  assert.equal(record.output.category, "billing");
  assert.equal(record.output.destinationQueue, "billing_review");
  assert.equal(record.output.needsHuman, true);
  assert.match(record.output.escalationReason.toLowerCase(), /payment discrepancy/);
  assert.ok(record.output.sources.includes("BILL-04"));
  assert.ok(record.output.missingFieldIds.includes("transaction_reference"));
  assert.equal(record.output.actionStatus, "pending_approval");
});

test("2(d) Abuse/off-topic: 'this portal is garbage' => low confidence (<75), general_review, needsHuman true", async () => {
  const { record } = await runPipeline(
    { text: "this portal is garbage" },
    { forceFallback: true }
  );
  assert.ok(record.output.confidence < 75, `Expected <75, got ${record.output.confidence}`);
  assert.equal(record.output.destinationQueue, "general_review");
  assert.equal(record.output.needsHuman, true);
});

test("2(d) Bare word 'portal' must not give TECH-01 high confidence", async () => {
  const { record } = await runPipeline(
    { text: "portal" },
    { forceFallback: true }
  );
  assert.ok(record.output.confidence < 75, `Expected <75, got ${record.output.confidence}`);
  assert.equal(record.output.destinationQueue, "general_review");
  assert.equal(record.output.needsHuman, true);
});

test("2(e) Multi-intent: billing beats examination, secondaryIntents populated and acknowledged", async () => {
  const { record } = await runPipeline(
    { text: "I was charged twice TXN-2026-12345 and my admit card is not showing" },
    { forceFallback: true }
  );
  assert.equal(record.output.category, "billing");
  assert.equal(record.output.destinationQueue, "billing_review");
  assert.ok(Array.isArray(record.output.secondaryIntents));
  assert.ok(
    record.output.secondaryIntents.some(
      (s) => s.category === "examination" && s.sourceId === "EXAM-01"
    )
  );
  assert.match(record.output.suggestedReply.toLowerCase(), /admit card/);
  assert.match(record.output.suggestedReply.toLowerCase(), /noted|follow up/);
});

test("2(f) High/critical urgency + intervention: scholarship 'deadline today, shows rejected' escalates", async () => {
  const { record } = await runPipeline(
    { text: "My scholarship deadline today, shows rejected SCH-2026-8888" },
    { forceFallback: true }
  );
  assert.ok(["high", "critical"].includes(record.output.urgency));
  assert.equal(record.output.destinationQueue, "scholarship_support");
  assert.equal(record.output.needsHuman, true);
});

test("2(g) TECH-01 paired: portalOutage=false asks student_id + error_message, no outage claim", async () => {
  const text = "I cannot log into the portal, the page keeps crashing with an error";
  const off = await runPipeline(
    { text },
    { forceFallback: true, systemStatusOverride: { portalOutage: false } }
  );
  assert.equal(off.record.output.destinationQueue, "it_support");
  assert.equal(off.record.output.needsHuman, false);
  assert.deepEqual(off.record.output.missingFieldIds, ["student_id", "error_message"]);
  assert.doesNotMatch(off.record.output.suggestedReply.toLowerCase(), /widespread.*outage/);

  const on = await runPipeline(
    { text },
    { forceFallback: true, systemStatusOverride: { portalOutage: true, incidentId: "INC-PAIR-1" } }
  );
  assert.equal(on.record.output.destinationQueue, "it_support");
  assert.equal(on.record.output.needsHuman, true);
  assert.equal(on.record.audit.technicalIncident, true);
});

// Task 2(h): 10 Hinglish/Hindi-in-Roman tests
const HINGLISH_CASES = [
  {
    name: "payment do baar kata",
    text: "mera payment do baar kata hai",
    category: "billing",
    queue: "billing_review",
    needsHuman: true,
    source: "BILL-02",
  },
  {
    name: "paisa wapas chahiye",
    text: "mera paisa wapas chahiye TXN-2026-77889",
    category: "billing",
    queue: "billing_review",
    needsHuman: true,
    source: "BILL-02",
  },
  {
    name: "admit card nahi mil raha",
    text: "mera admit card nahi mil raha hai",
    category: "examination",
    queue: "examination_support",
    needsHuman: true,
    source: "EXAM-01",
  },
  {
    name: "registration nahi ho raha",
    text: "mera registration nahi ho raha hai",
    category: "registration",
    queue: "registration_support",
    needsHuman: false,
    source: "REG-01",
  },
  {
    name: "password bhool gaya",
    text: "main apna password bhool gaya hun",
    category: "account_access",
    queue: "it_support",
    needsHuman: false,
    source: "ACC-01",
  },
  {
    name: "scholarship ka status",
    text: "meri scholarship ka status kya hai",
    category: "scholarship",
    queue: "scholarship_support",
    needsHuman: false,
    source: "SCH-01",
  },
  {
    name: "portal chal nahi raha (outage=false)",
    text: "portal chal nahi raha hai",
    category: "technical",
    queue: "it_support",
    needsHuman: false,
    source: "TECH-01",
    systemStatusOverride: { portalOutage: false },
  },
  {
    name: "portal chal nahi raha (outage=true)",
    text: "portal chal nahi raha hai",
    category: "technical",
    queue: "it_support",
    needsHuman: true,
    source: "TECH-01",
    systemStatusOverride: { portalOutage: true, incidentId: "INC-HI-1" },
  },
  {
    name: "fees galat jagah chala gaya",
    text: "meri fees galat jagah chala gaya record sahi karo",
    category: "billing",
    queue: "billing_review",
    needsHuman: true,
    source: "BILL-03",
  },
  {
    name: "hall ticket download nahi ho raha",
    text: "hall ticket download nahi ho raha hai",
    category: "examination",
    queue: "examination_support",
    needsHuman: true,
    source: "EXAM-01",
  },
];

for (const hc of HINGLISH_CASES) {
  test(`2(h) Hinglish: ${hc.name}`, async () => {
    const { record } = await runPipeline(
      { text: hc.text },
      { forceFallback: true, systemStatusOverride: hc.systemStatusOverride || null }
    );
    assert.equal(record.output.category, hc.category);
    assert.equal(record.output.destinationQueue, hc.queue);
    assert.equal(record.output.needsHuman, hc.needsHuman);
    assert.ok(record.output.sources.includes(hc.source));
  });
}

test("3. Confidence calibration: missing fields never reduce confidence & score capped 5..98", () => {
  const short = keywordExtract("portal", config);
  assert.ok(short.confidence >= 5 && short.confidence <= 98);
  assert.ok(short.confidence < 75);

  const dupNoRef = keywordExtract("I was charged twice for tuition", config);
  const dupWithRef = keywordExtract("I was charged twice for tuition TXN-2026-12345", config);
  assert.equal(dupNoRef.confidence, dupWithRef.confidence);
  assert.ok(dupNoRef.confidence >= 75 && dupNoRef.confidence <= 98);
});
