import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config.js";
import { deadlineExtract } from "../src/pipeline/keywordExtract.js";
import { runPipeline } from "../src/pipeline/runPipeline.js";

const config = loadConfig();
// Fixed mocked clock: 2026-12-19T10:00:00.000Z
const MOCK_NOW = new Date("2026-12-19T10:00:00.000Z");

test("DL-01: 'ten minutes' => +10 min, source='text', critical urgency", async () => {
  const res = deadlineExtract("Registration closes in ten minutes!", MOCK_NOW, config.academicCalendar);
  assert.equal(res.source, "text");
  assert.equal(res.deadlineAt, "2026-12-19T10:10:00.000Z");
  assert.match(res.evidence.toLowerCase(), /ten minutes/);

  const { record } = await runPipeline(
    { text: "I was charged twice. Registration closes in ten minutes." },
    { forceFallback: true, now: MOCK_NOW }
  );
  assert.equal(record.output.urgency, "critical");
  assert.equal(record.output.minutesToDeadline, 10);
});

test("DL-02: '10 min' => +10 min, critical", async () => {
  const { record } = await runPipeline(
    { text: "Need help in 10 min, registration blocked" },
    { forceFallback: true, now: MOCK_NOW }
  );
  assert.equal(record.output.minutesToDeadline, 10);
  assert.equal(record.output.urgency, "critical");
  assert.ok(record.output.deadlineEvidence);
});

test("DL-03: 'in 2 hours' => +120 min, source='text', >= high", async () => {
  const { record } = await runPipeline(
    { text: "My registration is blocked and closes in 2 hours" },
    { forceFallback: true, now: MOCK_NOW }
  );
  assert.equal(record.output.minutesToDeadline, 120);
  assert.ok(["high", "critical"].includes(record.output.urgency));
});

test("DL-04: 'closes today' => < 24h, >= high", async () => {
  const res = deadlineExtract("Fee portal closes today", MOCK_NOW, config.academicCalendar);
  assert.equal(res.source, "text");
  assert.ok(res.deadlineAt);
  const diffMin = (new Date(res.deadlineAt).getTime() - MOCK_NOW.getTime()) / 60_000;
  assert.ok(diffMin > 0 && diffMin < 1440);
});

test("DL-05: 'tomorrow' => +20h (< 24h), >= high", async () => {
  const { record } = await runPipeline(
    { text: "My admit card is needed tomorrow" },
    { forceFallback: true, now: MOCK_NOW }
  );
  assert.equal(record.output.minutesToDeadline, 1200);
  assert.ok(["high", "critical"].includes(record.output.urgency));
});

test("DL-06: Hinglish 'abhi' => +10 min, critical", async () => {
  const { record } = await runPipeline(
    { text: "Mera payment do baar kata hai abhi help karo" },
    { forceFallback: true, now: MOCK_NOW }
  );
  assert.equal(record.output.minutesToDeadline, 10);
  assert.equal(record.output.urgency, "critical");
  assert.equal(record.output.deadlineEvidence, "abhi");
});

test("DL-07: Hinglish 'aaj' => same-day deadline (< 24h), >= high", async () => {
  const res = deadlineExtract("scholarship deadline aaj hai", MOCK_NOW, config.academicCalendar);
  assert.ok(res.deadlineAt);
  const diffMin = (new Date(res.deadlineAt).getTime() - MOCK_NOW.getTime()) / 60_000;
  assert.ok(diffMin > 0 && diffMin < 1440);
});

test("DL-08: Hinglish 'kal' => +20h (< 24h), >= high", async () => {
  const { record } = await runPipeline(
    { text: "Mera exam kal hai admit card nahi mil raha" },
    { forceFallback: true, now: MOCK_NOW }
  );
  assert.equal(record.output.minutesToDeadline, 1200);
  assert.ok(["high", "critical"].includes(record.output.urgency));
  assert.equal(record.output.deadlineEvidence, "kal");
});

test("DL-09: Named calendar event 'registration closes' resolves against mocked clock", () => {
  const res = deadlineExtract("Help, registration closes soon!", MOCK_NOW, config.academicCalendar);
  assert.equal(res.source, "calendar");
  assert.equal(res.evidence, "registration closes");
  assert.equal(res.deadlineAt, "2026-12-19T10:45:00.000Z"); // +45 min from academic-calendar.json
});

test("DL-10: Named calendar event 'exam tomorrow' resolves against mocked clock", () => {
  const res = deadlineExtract("My exam tomorrow and admit card missing", MOCK_NOW, config.academicCalendar);
  assert.equal(res.source, "calendar");
  assert.equal(res.evidence, "exam tomorrow");
  assert.equal(res.deadlineAt, "2026-12-20T04:00:00.000Z"); // +18h from academic-calendar.json
});

test("DL-11: PAIRED — same text with vs without deadline phrase flips urgency", async () => {
  const noDl = await runPipeline(
    { text: "My registration is not working" },
    { forceFallback: true, now: MOCK_NOW }
  );
  const withDl = await runPipeline(
    { text: "My registration is not working and closes in 15 min" },
    { forceFallback: true, now: MOCK_NOW }
  );
  assert.equal(noDl.record.output.urgency, "medium");
  assert.equal(noDl.record.output.deadlineAt, null);
  assert.equal(withDl.record.output.urgency, "critical");
  assert.equal(withDl.record.output.minutesToDeadline, 15);
});

test("DL-12: Honest countdown — no deadline phrase returns all null fields", async () => {
  const { record } = await runPipeline(
    { text: "How can I download my admit card?" },
    { forceFallback: true, now: MOCK_NOW }
  );
  assert.equal(record.output.deadlineAt, null);
  assert.equal(record.output.minutesToDeadline, null);
  assert.equal(record.output.deadlineEvidence, null);
});
