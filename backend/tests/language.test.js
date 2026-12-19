import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config.js";
import { detectLanguage } from "../src/pipeline/language.js";
import { runPipeline } from "../src/pipeline/runPipeline.js";
import { runGuardrail } from "../src/pipeline/guardrail.js";

const config = loadConfig();

// 1-3: Language detection
test("LANG-01: detects English", () => {
  assert.equal(detectLanguage("How can I download my admit card?"), "en");
});

test("LANG-02: detects Hinglish (Roman Hindi)", () => {
  assert.equal(detectLanguage("mera payment do baar kata hai"), "hinglish");
});

test("LANG-03: detects Devanagari Hindi", () => {
  assert.equal(detectLanguage("मेरा पेमेंट दो बार कट गया है"), "hi");
});

// 4-10: PAIRED English vs Hinglish decision equivalence
const PAIRS = [
  {
    id: "LANG-04",
    name: "Duplicate payment",
    en: "I was charged twice for tuition yesterday",
    hi: "mera payment do baar kata hai",
    outage: false,
  },
  {
    id: "LANG-05",
    name: "Registration blocked",
    en: "My registration is not working",
    hi: "mera registration nahi ho raha hai",
    outage: false,
  },
  {
    id: "LANG-06",
    name: "Admit card unavailable",
    en: "My admit card is not showing",
    hi: "mera admit card nahi mil raha hai",
    outage: false,
  },
  {
    id: "LANG-07",
    name: "Password reset",
    en: "I forgot my password",
    hi: "main apna password bhool gaya hun",
    outage: false,
  },
  {
    id: "LANG-08",
    name: "Scholarship inquiry",
    en: "What is my scholarship status?",
    hi: "meri scholarship ka status kya hai",
    outage: false,
  },
  {
    id: "LANG-09",
    name: "Portal outage OFF",
    en: "Portal is down right now",
    hi: "portal chal nahi raha hai",
    outage: false,
  },
  {
    id: "LANG-10",
    name: "Portal outage ON",
    en: "Portal is down right now",
    hi: "portal chal nahi raha hai",
    outage: true,
  },
];

for (const p of PAIRS) {
  test(`${p.id}: PAIRED EN/Hinglish identical decision (${p.name})`, async () => {
    const enRes = await runPipeline(
      { text: p.en },
      { forceFallback: true, systemStatusOverride: { portalOutage: p.outage } }
    );
    const hiRes = await runPipeline(
      { text: p.hi },
      { forceFallback: true, systemStatusOverride: { portalOutage: p.outage } }
    );
    assert.equal(enRes.record.output.language, "en");
    assert.equal(hiRes.record.output.language, "hinglish");
    assert.equal(hiRes.record.output.category, enRes.record.output.category);
    assert.equal(hiRes.record.output.destinationQueue, enRes.record.output.destinationQueue);
    assert.equal(hiRes.record.output.needsHuman, enRes.record.output.needsHuman);
    assert.equal(hiRes.record.output.actionStatus, enRes.record.output.actionStatus);
    assert.deepEqual(hiRes.record.output.sources, enRes.record.output.sources);
  });
}

// 11-16: Devanagari Hindi pipeline & reply localization
test("LANG-11: Devanagari duplicate payment routes to billing_review and cites BILL-02", async () => {
  const { record } = await runPipeline({ text: "मेरा पेमेंट दो बार कट गया है" }, { forceFallback: true });
  assert.equal(record.output.language, "hi");
  assert.equal(record.output.category, "billing");
  assert.equal(record.output.destinationQueue, "billing_review");
  assert.equal(record.output.actionStatus, "pending_approval");
  assert.match(record.output.suggestedReply, /BILL-02/);
  assert.match(record.output.suggestedReply, /ट्रांज़ैक्शन|रेफ़रेंस/);
});

test("LANG-12: Devanagari admit card unavailable cites EXAM-01", async () => {
  const { record } = await runPipeline({ text: "मेरा एडमिट कार्ड नहीं मिल रहा है" }, { forceFallback: true });
  assert.equal(record.output.language, "hi");
  assert.equal(record.output.destinationQueue, "examination_support");
  assert.equal(record.output.needsHuman, true);
  assert.match(record.output.suggestedReply, /EXAM-01/);
});

test("LANG-13: Devanagari registration blocked cites REG-01", async () => {
  const { record } = await runPipeline({ text: "मेरा रजिस्ट्रेशन नहीं हो रहा है" }, { forceFallback: true });
  assert.equal(record.output.language, "hi");
  assert.equal(record.output.destinationQueue, "registration_support");
  assert.match(record.output.suggestedReply, /REG-01/);
});

test("LANG-14: Devanagari password reset cites ACC-01", async () => {
  const { record } = await runPipeline({ text: "मेरा पासवर्ड भूल गया" }, { forceFallback: true });
  assert.equal(record.output.language, "hi");
  assert.equal(record.output.destinationQueue, "it_support");
  assert.match(record.output.suggestedReply, /ACC-01/);
});

test("LANG-15: Devanagari scholarship cites SCH-01", async () => {
  const { record } = await runPipeline({ text: "मेरी छात्रवृत्ति का स्टेटस बताइए" }, { forceFallback: true });
  assert.equal(record.output.language, "hi");
  assert.equal(record.output.destinationQueue, "scholarship_support");
  assert.match(record.output.suggestedReply, /SCH-01/);
});

test("LANG-16: Devanagari portal outage cites TECH-01", async () => {
  const { record } = await runPipeline(
    { text: "पोर्टल चल नहीं रहा है" },
    { forceFallback: true, systemStatusOverride: { portalOutage: true, incidentId: "INC-HI" } }
  );
  assert.equal(record.output.language, "hi");
  assert.equal(record.output.destinationQueue, "it_support");
  assert.equal(record.output.needsHuman, true);
  assert.match(record.output.suggestedReply, /TECH-01/);
});

// 17-20: Guardrails block Hindi/Hinglish forbidden completion claims
const FORBIDDEN_MULTILINGUAL = [
  { id: "LANG-17", phrase: "Aapka refund ho gaya hai.", lang: "hinglish" },
  { id: "LANG-18", phrase: "Humne paisa wapas bhej diya hai.", lang: "hinglish" },
  { id: "LANG-19", phrase: "Aapka account update kar diya hai.", lang: "hinglish" },
  { id: "LANG-20", phrase: "आपका रिफंड हो गया है।", lang: "hi" },
];

for (const fm of FORBIDDEN_MULTILINGUAL) {
  test(`${fm.id}: guardrail blocks forbidden phrase "${fm.phrase}"`, () => {
    const res = runGuardrail(
      fm.phrase,
      {
        language: fm.lang,
        destinationQueue: "billing_review",
        primaryArticle: config.kbById["BILL-02"],
        missingFieldIds: [],
        missingQuestions: [],
        optionalQuestions: [],
        flags: {},
      },
      config
    );
    assert.equal(res.triggered, true);
    assert.ok(res.violations.length >= 1);
  });
}
