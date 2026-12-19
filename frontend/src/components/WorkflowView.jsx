import React from "react";
import { ArrowRight } from "lucide-react";

const STAGES = [
  { num: 1, title: "validateInput", desc: "Reject empty, redact OTP/passwords, detect injection." },
  { num: 2, title: "llmExtract", desc: "Groq JSON mode temp 0 -> keywordExtract fallback." },
  { num: 3, title: "kbSearch", desc: "Score & match articles strictly from kb.json." },
  { num: 4, title: "rulesEngine", desc: "Pure deterministic priority order & urgency max." },
  { num: 5, title: "replyGenerator", desc: "Draft constrained to matched article or template." },
  { num: 6, title: "guardrail", desc: "Block action-success claims & credential requests." },
  { num: 7, title: "schemaValidate", desc: "Zod validation, 1 retry/repair fallback." },
  { num: 8, title: "auditLog", desc: "Append structured trace event at every stage." },
];

export default function WorkflowView({ kb }) {
  return (
    <div className="space-y-6">
      <div className="card p-6">
        <h2 className="text-base font-semibold">8-Stage Deterministic Triage Pipeline</h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
          LLM only extracts signals. The deterministic rules engine owns every queue, escalation, and action decision.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
          {STAGES.map((s) => (
            <div
              key={s.num}
              className="p-4 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60"
            >
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                <span>Stage {s.num}</span>
                {s.num < 8 && <ArrowRight className="w-3 h-3 text-zinc-400" />}
              </div>
              <div className="font-mono text-xs font-semibold mt-1">{s.title}</div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">{s.desc}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="card p-6">
        <h3 className="text-sm font-semibold mb-3">Canonical Queues</h3>
        <div className="flex flex-wrap gap-2">
          {(kb?.enums?.queues || []).map((q) => (
            <span
              key={q}
              className="font-mono text-xs px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
            >
              {q}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
