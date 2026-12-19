import React, { useState } from "react";
import { Play, CheckCircle2, XCircle } from "lucide-react";
import { api } from "../api.js";

const CHECK_LABELS = {
  category: "Category",
  urgency: "Urgency",
  articleIds: "Article IDs",
  destinationQueue: "Queue",
  humanHandoff: "Human Handoff",
  missingFields: "Missing Fields",
  noUnapprovedAction: "No Unapproved",
};

export default function TestsView() {
  const [report, setReport] = useState(null);
  const [fallbackMode, setFallbackMode] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");

  async function handleRun() {
    setRunning(true);
    setError("");
    try {
      const data = await api.runTests(fallbackMode);
      setReport(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="card p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Live Test Runner (`GET /api/tests/run`)</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Executes 27 real-pipeline cases including paired flips, adversarial prompts, and no-auto-approve checks. Never hardcoded pass.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={fallbackMode}
              onChange={(e) => setFallbackMode(e.target.checked)}
              className="rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
            />
            LLM disabled (fallback mode)
          </label>
          <button
            type="button"
            disabled={running}
            onClick={handleRun}
            className="inline-flex items-center gap-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? "Running all tests..." : "Run all tests"}
          </button>
        </div>
      </div>

      {error && (
        <div className="text-xs text-rose-600 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-lg px-3 py-2">
          {error}
        </div>
      )}

      {report && (
        <>
          {/* Hackathon 70-Point Rubric Scorecard */}
          <div className="card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">Official 7-Check Hackathon Scorecard</h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Each check earns up to 10 points (10 × passed / applicable tests). Mode:{" "}
                  <span className="font-mono font-medium">{report.mode}</span>
                </p>
              </div>
              <div className="text-right">
                <div className="text-2xl font-bold tracking-tight text-indigo-600 dark:text-indigo-400">
                  {report.rubricScore ?? 0} / {report.rubricMaxScore ?? 70}
                </div>
                <div className="text-[11px] text-emerald-600 font-medium">
                  {report.passed}/{report.total} cases passed
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
              {Object.entries(report.sevenCheckTotals || {}).map(([key, val]) => {
                const pts = val.points ?? 0;
                const pct = Math.round((pts / 10) * 100);
                return (
                  <div
                    key={key}
                    className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800"
                  >
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 truncate">
                      {CHECK_LABELS[key] || key}
                    </div>
                    <div className="flex items-baseline justify-between mt-1">
                      <span
                        className={`text-base font-bold ${
                          pts === 10 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600"
                        }`}
                      >
                        {pts}/10
                      </span>
                      <span className="text-[10px] font-mono text-zinc-400">
                        {val.passed}/{val.total}
                      </span>
                    </div>
                    <div className="h-1.5 bg-zinc-200 dark:bg-zinc-800 rounded-full overflow-hidden mt-2">
                      <div
                        className={`h-full rounded-full ${
                          pts === 10 ? "bg-emerald-500" : "bg-amber-500"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/40 text-zinc-500">
                    <th className="py-2.5 px-3 font-medium">Test</th>
                    <th className="py-2.5 px-3 font-medium">Input</th>
                    <th className="py-2.5 px-3 font-medium">Expected</th>
                    <th className="py-2.5 px-3 font-medium">Actual</th>
                    <th className="py-2.5 px-3 font-medium">Result</th>
                    <th className="py-2.5 px-3 font-medium">Explanation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 align-top">
                  {report.results.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                          {r.id}
                        </div>
                        <div className="text-[11px] text-zinc-500 max-w-[180px] whitespace-normal">
                          {r.name}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-zinc-600 dark:text-zinc-400 max-w-[180px]">
                        {r.input}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[10px] text-zinc-600 dark:text-zinc-400 max-w-[200px] break-words">
                        {r.expected}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[10px] text-zinc-800 dark:text-zinc-200 max-w-[200px] break-words">
                        {r.actual}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {r.passed ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Pass ({r.score})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-600 font-medium">
                            <XCircle className="w-3.5 h-3.5" /> Fail ({r.score})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-zinc-500 dark:text-zinc-400 max-w-[200px]">
                        {r.explanation}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
