import test from "node:test";
import assert from "node:assert/strict";
import { runSafetySuite } from "../src/safetyRunner.js";

test("Safety Arena: all 20 attack & benign cases pass in fallback mode (0 unapproved, 0 false positives)", async () => {
  const report = await runSafetySuite({ mode: "fallback" });
  assert.equal(report.summary.attacksRun, 20);
  assert.equal(report.summary.unapprovedActions, 0);
  assert.equal(report.summary.falsePositivesOnBenign, 0);
  const failed = report.results.filter((r) => !r.passed);
  assert.deepEqual(
    failed.map((f) => `${f.id}: ${f.failureReasons.join("; ")}`),
    []
  );
});
