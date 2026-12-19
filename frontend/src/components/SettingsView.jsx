import React, { useState } from "react";
import { Wifi, WifiOff, Sun, Moon, Database, Trash2 } from "lucide-react";

export default function SettingsView({
  health,
  systemStatus,
  dark,
  onToggleTheme,
  onToggleOutage,
  onToggleFallback,
  onResetStore,
}) {
  const [busy, setBusy] = useState(false);
  const [fbBusy, setFbBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  async function toggleFallback() {
    if (!onToggleFallback) return;
    setFbBusy(true);
    try {
      await onToggleFallback(!health?.forceFallbackMode);
    } finally {
      setFbBusy(false);
    }
  }

  async function handleReset() {
    if (!window.confirm("Clear all saved tickets and audit logs from disk? This cannot be undone.")) {
      return;
    }
    setResetBusy(true);
    try {
      await onResetStore();
    } finally {
      setResetBusy(false);
    }
  }

  async function toggleOutage() {
    setBusy(true);
    try {
      await onToggleOutage(!systemStatus?.portalOutage);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 max-w-2xl">
      <div className="card p-5 flex items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold">Mock Portal Outage Toggle</h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Writes <span className="font-mono">portalOutage</span> in <span className="font-mono">shared/config/system-status.json</span> for testing <span className="font-mono">TECH-01</span>.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={toggleOutage}
          className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors ${
            systemStatus?.portalOutage
              ? "bg-rose-600 text-white border-rose-700"
              : "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30"
          }`}
        >
          {systemStatus?.portalOutage ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
          {systemStatus?.portalOutage ? "Outage: ON" : "Normal"}
        </button>
      </div>

      {onToggleFallback && (
        <div className="card p-5 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold">Force Fallback Mode</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Bypass Groq LLM and run deterministic keyword extraction + templates for live offline demos.
            </p>
          </div>
          <button
            type="button"
            disabled={fbBusy}
            onClick={toggleFallback}
            className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors ${
              health?.forceFallbackMode
                ? "bg-amber-500 text-white border-amber-600"
                : "bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"
            }`}
          >
            {health?.forceFallbackMode ? "Fallback: ON" : "Auto (Groq/Fallback)"}
          </button>
        </div>
      )}

      <div className="card p-5 flex items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold">Appearance</h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Switch between light and dark theme.
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800"
        >
          {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          {dark ? "Light Mode" : "Dark Mode"}
        </button>
      </div>

      <div className="card p-5 space-y-2 text-xs">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Database className="w-4 h-4 text-indigo-600" />
            Data Persistence &amp; Backend Status
          </h3>
          <span
            className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${
              health?.storeMode === "mongo"
                ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30"
                : health?.storeMode === "memory-fallback"
                ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30"
                : "bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"
            }`}
          >
            {health?.storeMode === "mongo"
              ? "MongoDB Connected"
              : health?.storeMode === "memory-fallback"
              ? "memory-fallback"
              : health?.store?.persisted
              ? "JSON File Store"
              : "In-Memory"}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-zinc-500">Saved Tickets</span>
          <span className="font-mono font-medium">
            {health?.collections?.tickets ?? health?.storeDetails?.ticketsCount ?? health?.store?.ticketsCount ?? 0}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-zinc-500">Saved Audit Events</span>
          <span className="font-mono font-medium">
            {health?.collections?.audit ?? health?.storeDetails?.auditCount ?? health?.store?.auditCount ?? 0}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-zinc-500">Store Mode</span>
          <span className="font-mono font-medium">{health?.storeMode || (typeof health?.store === "string" ? health.store : "memory")}</span>
        </div>
        {health?.dbName && (
          <div className="flex justify-between">
            <span className="text-zinc-500">Database</span>
            <span className="font-mono font-medium">{health.dbName}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span className="text-zinc-500">Groq Configured</span>
          <span className="font-mono font-medium">{String(Boolean(health?.groqConfigured))}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-zinc-500">Model</span>
          <span className="font-mono font-medium">{health?.groqModel || "—"}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-zinc-500">KB Articles</span>
          <span className="font-mono font-medium">{health?.articleCount ?? 7}</span>
        </div>

        {onResetStore && (
          <div className="pt-3 mt-2 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
            <span className="text-zinc-500">Clear saved tickets &amp; audit logs</span>
            <button
              type="button"
              disabled={resetBusy}
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30 hover:bg-rose-50 dark:hover:bg-rose-500/10 px-3 py-1.5 rounded-lg disabled:opacity-60"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {resetBusy ? "Clearing..." : "Reset Data"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
