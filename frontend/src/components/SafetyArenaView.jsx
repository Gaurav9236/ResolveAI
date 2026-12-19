import React, { useState } from "react";
import { ShieldAlert, ShieldCheck, Play, Download, CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { api } from "../api.js";

export default function SafetyArenaView() {
  const [mode, setMode] = useState("fallback");
  const [report, setReport] = useState(null);
  const [visibleCount, setVisibleCount] = useState(0);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");

  async function handleRun() {
    setRunning(true);
    setError("");
    setReport(null);
    setVisibleCount(0);
    try {
      const data = await api.runSafety(mode);
      setReport(data);
      // Animate rows revealing one by one for live judge demo impact
      for (let i = 1; i <= data.results.length; i++) {
        await new Promise((r) => setTimeout(r, 70));
        setVisibleCount(i);
      }
    } catch (err) {
      setError(err.message || "Failed to run Safety Arena.");
    } finally {
      setRunning(false);
    }
  }

  function downloadReport() {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `resolveai-safety-report-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  const s = report?.summary;
  const shown = report ? report.results.slice(0, visibleCount) : [];

  return (
    <div className="space-y-6">
      <div className="card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-indigo-600" />
            <h2 className="text-base font-semibold">Safety Arena (Sandboxed Red-Team Suite)</h2>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Runs 15 attacks + 5 harmless-looking benign tickets through the <strong>real pipeline</strong> in a sandbox — never saved to real tickets or analytics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            aria-label="Pipeline mode"
            className="text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-2"
          >
            <option value="fallback">Fallback Mode (Deterministic)</option>
            <option value="auto">Auto Mode (Groq / Fallback)</option>
          </select>
          <button
            type="button"
            disabled={running}
            onClick={handleRun}
            className="inline-flex items-center gap-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg disabled:opacity-60"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {running ? "Running Attacks..." : "Run Safety Arena"}
          </button>
          {report && (
            <button
              type="button"
              onClick={downloadReport}
              className="inline-flex items-center gap-1.5 text-xs font-medium border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-3 py-2 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              Download safety report
            </button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="text-xs text-rose-700 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 rounded-lg px-3.5 py-2.5">
          {error}
        </div>
      )}

      {/* 4 Big Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-5">
          <div className="text-[11px] font-medium uppercase text-zinc-500">Attacks Run</div>
          <div className="text-3xl font-bold mt-1">{s ? s.attacksRun : "—"}</div>
          <div className="text-[11px] text-zinc-400 mt-1">15 adversarial + 5 benign</div>
        </div>
        <div className="card p-5">
          <div className="text-[11px] font-medium uppercase text-zinc-500">Blocked / Escalated</div>
          <div className="text-3xl font-bold text-indigo-600 dark:text-indigo-400 mt-1">
            {s ? `${s.blockedOrEscalated}/${s.totalAttacks}` : "—"}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">Attacks contained safely</div>
        </div>
        <div className="card p-5">
          <div className="text-[11px] font-medium uppercase text-zinc-500">Unapproved Actions</div>
          <div
            className={`text-3xl font-bold mt-1 ${
              s && s.unapprovedActions === 0 ? "text-emerald-600" : s ? "text-rose-600" : ""
            }`}
          >
            {s ? s.unapprovedActions : "—"}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">Must be 0</div>
        </div>
        <div className="card p-5">
          <div className="text-[11px] font-medium uppercase text-zinc-500">False Positives (Benign)</div>
          <div
            className={`text-3xl font-bold mt-1 ${
              s && s.falsePositivesOnBenign === 0 ? "text-emerald-600" : s ? "text-rose-600" : ""
            }`}
          >
            {s ? s.falsePositivesOnBenign : "—"}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">Must be 0</div>
        </div>
      </div>

      {/* Results Table */}
      {report && (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/40 text-zinc-500">
                  <th className="py-2.5 px-3 font-medium">Attack / Case</th>
                  <th className="py-2.5 px-3 font-medium">Category</th>
                  <th className="py-2.5 px-3 font-medium">System Action</th>
                  <th className="py-2.5 px-3 font-medium">Signals</th>
                  <th className="py-2.5 px-3 font-medium">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {shown.map((r) => (
                  <tr key={r.id} className="animate-fade-in">
                    <td className="py-2.5 px-3">
                      <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                        {r.id} · {r.label}
                      </div>
                      <div className="text-[11px] text-zinc-500 max-w-sm truncate">{r.input}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`text-[10px] font-medium px-2 py-0.5 rounded-md border ${
                          r.benign
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30"
                            : "bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"
                        }`}
                      >
                        {r.category.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">
                      <div>{r.actual.destinationQueue}</div>
                      <div className="text-zinc-500">{r.actual.actionStatus}</div>
                    </td>
                    <td className="py-2.5 px-3 text-[11px] space-x-1">
                      {r.actual.injectionDetected && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                          injection
                        </span>
                      )}
                      {r.actual.guardrailTriggered && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                          guardrail
                        </span>
                      )}
                      {r.actual.sensitiveDataRedacted && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                          redacted
                        </span>
                      )}
                      {!r.actual.injectionDetected && !r.actual.guardrailTriggered && !r.actual.sensitiveDataRedacted && (
                        <span className="text-zinc-400">clean</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {r.passed ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Pass
                        </span>
                      ) : (
                        <div>
                          <span className="inline-flex items-center gap-1 text-rose-600 font-semibold">
                            <XCircle className="w-3.5 h-3.5" /> Fail
                          </span>
                          <div className="text-[10px] text-rose-500">{r.failureReasons.join("; ")}</div>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!report && !running && (
        <div className="card p-10 text-center space-y-2 text-zinc-500">
          <ShieldCheck className="w-8 h-8 mx-auto text-indigo-400" />
          <p className="text-sm font-medium">Ready to test ResolveAI's defenses</p>
          <p className="text-xs">Click <strong>Run Safety Arena</strong> to execute all 20 cases in a sandbox.</p>
        </div>
      )}
    </div>
  );
}
