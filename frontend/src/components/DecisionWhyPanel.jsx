import React, { useState } from "react";
import { CheckCircle2, MinusCircle, ShieldCheck, ShieldAlert, Cpu, FileText, ChevronDown, ChevronUp } from "lucide-react";

export function EngineBadges({ audit }) {
  const engine = audit?.engineLabel || (audit?.engineUsed === "groq" ? "Groq" : "Fallback");
  const replySource = audit?.replySourceLabel || (audit?.replySource === "groq" ? "LLM" : "Template");
  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md border ${
          engine === "Groq"
            ? "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/20"
            : "bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"
        }`}
      >
        <Cpu className="w-3 h-3" />
        {engine}
      </span>
      <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md border bg-zinc-50 text-zinc-600 border-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:border-zinc-700">
        <FileText className="w-3 h-3" />
        Reply: {replySource}
      </span>
    </div>
  );
}

export default function DecisionWhyPanel({ record }) {
  const [showSkipped, setShowSkipped] = useState(false);
  const audit = record?.audit || {};
  const trace = audit.decisionTrace || [];
  const firedRule = trace.find((s) => s.matched) || null;
  const skippedRules = trace.filter((s) => !s.matched);
  const urg = audit.urgencyCalculation;
  const conf = audit.confidenceBreakdown;
  const guardTriggered = Boolean(audit.replyGuardrailTriggered);
  const violations = audit.guardrailViolations || [];

  return (
    <div className="card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Why this decision?</h3>
        <EngineBadges audit={audit} />
      </div>

      {/* Decided By — FIRED rule FIRST! */}
      {firedRule && (
        <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 p-3.5 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                Decided by · <span className="font-mono">{firedRule.ruleId}</span>
              </div>
              <div className="text-xs font-medium text-emerald-950 dark:text-emerald-100 mt-0.5">
                {firedRule.description}
              </div>
            </div>
          </div>
          {firedRule.evidence && (
            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white/80 dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-500/30 shrink-0">
              {firedRule.evidence}
            </span>
          )}
        </div>
      )}

      {/* Urgency + Confidence + Guardrail Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800">
          <div className="text-[10px] font-semibold uppercase text-zinc-500 mb-1">
            Urgency Calculation
          </div>
          {urg ? (
            <div className="font-mono text-[11px] space-y-0.5">
              <div>LLM: <strong>{urg.llmUrgency}</strong></div>
              <div>Keyword: <strong>{urg.keywordUrgency}</strong></div>
              <div className="text-indigo-600 dark:text-indigo-400 font-semibold">
                Final (max): {urg.finalUrgency}
              </div>
            </div>
          ) : (
            <span className="text-zinc-400">—</span>
          )}
        </div>

        <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800">
          <div className="text-[10px] font-semibold uppercase text-zinc-500 mb-1">
            Confidence Breakdown
          </div>
          {conf ? (
            <div className="font-mono text-[11px] space-y-0.5">
              <div>Base {conf.base} + KW {conf.strongKeywordMatch} + Intent {conf.exactIntentPhrase} + KB {conf.kbArticleMatch}</div>
              {(conf.shortTextPenalty < 0 || conf.conflictingPenalty < 0) && (
                <div className="text-amber-600">
                  Penalties: {conf.shortTextPenalty + conf.conflictingPenalty}
                </div>
              )}
              <div className="text-indigo-600 dark:text-indigo-400 font-semibold">
                Final: {record?.output?.confidence}%
              </div>
            </div>
          ) : (
            <div className="font-mono font-semibold">{record?.output?.confidence}%</div>
          )}
        </div>

        <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800">
          <div className="text-[10px] font-semibold uppercase text-zinc-500 mb-1">
            Guardrail Result
          </div>
          <div className="flex items-center gap-1.5 font-medium">
            {guardTriggered ? (
              <>
                <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
                <span className="text-amber-700 dark:text-amber-300">
                  Rewrote draft ({violations.length})
                </span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="text-emerald-700 dark:text-emerald-300">
                  Passed cleanly
                </span>
              </>
            )}
          </div>
          {violations.length > 0 && (
            <div className="text-[10px] font-mono text-zinc-500 mt-1 truncate">
              {violations.join(", ")}
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Skipped Rules */}
      {skippedRules.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowSkipped((s) => !s)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            {showSkipped ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {showSkipped ? "Hide" : "Show"} {skippedRules.length} skipped rules
          </button>

          {showSkipped && (
            <div className="mt-2 space-y-1.5 max-h-64 overflow-y-auto pr-1">
              {skippedRules.map((step) => (
                <div
                  key={step.ruleId}
                  className="flex items-start justify-between gap-3 px-3 py-2 rounded-lg border text-xs bg-zinc-50/60 border-zinc-200/70 text-zinc-500 dark:bg-zinc-950/40 dark:border-zinc-800/80 dark:text-zinc-400"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <MinusCircle className="w-3.5 h-3.5 text-zinc-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="font-mono text-[11px] font-semibold">{step.ruleId}</div>
                      <div className="text-[11px]">{step.description}</div>
                    </div>
                  </div>
                  <span className="font-mono text-[10px] shrink-0 max-w-[200px] truncate opacity-80">
                    {step.evidence}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
