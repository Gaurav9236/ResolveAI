import React, { useState } from "react";
import { Sparkles, Check, Copy, Loader2 } from "lucide-react";
import DecisionWhyPanel from "./DecisionWhyPanel.jsx";

const PIPELINE_STEPS = [
  { id: "validate_input", label: "Validate", desc: "Sanitize text, redact secrets & detect injection" },
  { id: "extract", label: "Classify", desc: "Groq JSON extract (temperature 0) or keyword fallback" },
  { id: "kb_search", label: "KB Search", desc: "Match policy articles from /shared/config/kb.json" },
  { id: "rules_engine", label: "Rules", desc: "Deterministic priority rules & urgency check" },
  { id: "reply_generator", label: "Reply", desc: "Policy-constrained draft or safe template" },
  { id: "guardrail", label: "Guardrail", desc: "Block forbidden completion claims & OTP requests" },
];

export default function AiAgentView({ onCreateTicket }) {
  const [text, setText] = useState("");
  const [activeStep, setActiveStep] = useState(-1);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  async function handleRun(e) {
    e.preventDefault();
    if (!text.trim()) {
      setError("Please enter a ticket message.");
      return;
    }
    setError("");
    setResult(null);
    setRunning(true);
    setActiveStep(0);

    const apiPromise = onCreateTicket({ text: text.trim() });

    // Light up steps sequentially while/after the real API responds
    for (let i = 0; i < PIPELINE_STEPS.length; i++) {
      setActiveStep(i);
      await new Promise((r) => setTimeout(r, 220));
    }

    try {
      const created = await apiPromise;
      setActiveStep(PIPELINE_STEPS.length);
      setResult(created);
    } catch (err) {
      setError(err.message || "Pipeline failed.");
      setActiveStep(-1);
    } finally {
      setRunning(false);
    }
  }

  function handleCopy() {
    if (!result?.output) return;
    navigator.clipboard.writeText(JSON.stringify(result.output, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="space-y-6">
      <div className="card p-6">
        <div className="flex items-center gap-2 mb-1">
          <Sparkles className="w-4 h-4 text-indigo-600" />
          <h2 className="text-base font-semibold">AI Agent Pipeline Simulator</h2>
        </div>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Submit any student message to watch the 6 visible pipeline stages execute against the real backend API and inspect the validated JSON output.
        </p>

        <form onSubmit={handleRun} className="mt-4 space-y-3">
          <textarea
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g., I was charged twice. Registration closes in ten minutes. Refund me now."
            className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {error && (
            <div className="text-xs text-rose-600 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-lg px-3 py-2">
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={running}
            className="inline-flex items-center gap-2 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg disabled:opacity-60 transition-colors"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {running ? "Running Pipeline..." : "Analyze with AI Agent"}
          </button>
        </form>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {PIPELINE_STEPS.map((step, idx) => {
          const isDone = activeStep > idx;
          const isCurrent = activeStep === idx && running;
          return (
            <div
              key={step.id}
              className={`card p-3.5 transition-all duration-300 ${
                isCurrent
                  ? "border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50/40 dark:bg-indigo-500/10"
                  : isDone
                  ? "border-emerald-300 dark:border-emerald-500/40"
                  : ""
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                  Step {idx + 1}
                </span>
                {isDone ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : isCurrent ? (
                  <Loader2 className="w-3.5 h-3.5 text-indigo-500 animate-spin" />
                ) : (
                  <span className="w-2 h-2 rounded-full bg-zinc-200 dark:bg-zinc-700" />
                )}
              </div>
              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
                {step.label}
              </div>
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                {step.desc}
              </div>
            </div>
          );
        })}
      </div>

      {result && (
        <div className="space-y-4">
          <DecisionWhyPanel record={result} />
          <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold">Structured Output JSON</h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Engine: <span className="font-mono">{result.audit?.engineUsed}</span>
                {result.audit?.replyGuardrailTriggered && " • Guardrail rewrote reply"}
                {result.audit?.injectionDetected && " • Prompt injection flagged"}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? "Copied" : "Copy JSON"}
            </button>
          </div>
          <pre className="rounded-lg bg-zinc-950 text-zinc-100 p-4 text-xs overflow-x-auto leading-relaxed">
            {JSON.stringify(result.output, null, 2)}
          </pre>
          </div>
        </div>
      )}
    </div>
  );
}
