import React, { useState } from "react";
import {
  ShieldCheck,
  Sparkles,
  GitBranch,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Sun,
  Moon,
  ArrowRight,
} from "lucide-react";

const DEMO_ACCOUNTS = [
  {
    label: "Reviewer",
    name: "Aanya Sharma",
    email: "reviewer@resolveai.edu",
    password: "Resolve@2026",
    badge: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30",
  },
  {
    label: "Admin",
    name: "Rohan Verma",
    email: "admin@resolveai.edu",
    password: "Admin@2026",
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
  },
  {
    label: "Student",
    name: "Meera Patel",
    email: "student@resolveai.edu",
    password: "Student@2026",
    badge: "bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
  },
];

const HIGHLIGHTS = [
  { icon: Sparkles, title: "LLM Extracts Only", desc: "Groq JSON mode extracts signals; falls back cleanly to keywords." },
  { icon: GitBranch, title: "Deterministic Rules", desc: "Same ticket always produces the exact same queue & escalation." },
  { icon: ShieldCheck, title: "Strict Safety Guardrails", desc: "Blocks false completion claims, OTP leaks & prompt injection." },
  { icon: CheckCircle2, title: "Human-in-the-Loop", desc: "Nothing reaches approved without an explicit reviewer decision." },
];

export default function LoginView({ onLogin, dark, onToggleTheme }) {
  const [email, setEmail] = useState("reviewer@resolveai.edu");
  const [password, setPassword] = useState("Resolve@2026");
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submitCredentials(nextEmail, nextPassword) {
    setError("");
    setBusy(true);
    try {
      await onLogin(nextEmail.trim(), nextPassword);
    } catch (err) {
      setError(err.message || "Sign in failed. Check backend server on port 3001.");
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Please enter both email and password.");
      return;
    }
    submitCredentials(email, password);
  }

  function fillDemo(acc) {
    setEmail(acc.email);
    setPassword(acc.password);
    setError("");
  }

  return (
    <div className="min-h-screen flex bg-[#FAFAFA] dark:bg-[#09090B] text-zinc-900 dark:text-zinc-100">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:w-[46%] relative overflow-hidden bg-zinc-950 text-white p-12 flex-col justify-between">
        <div
          className="absolute inset-0 opacity-30 pointer-events-none"
          style={{
            background:
              "radial-gradient(600px circle at 20% 20%, rgba(79,70,229,0.55), transparent 60%), radial-gradient(500px circle at 80% 80%, rgba(99,102,241,0.35), transparent 60%)",
          }}
        />
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center font-bold text-sm shadow-lg shadow-indigo-500/30">
            R
          </div>
          <div>
            <div className="text-base font-semibold tracking-tight leading-none">ResolveAI</div>
            <div className="text-[11px] text-zinc-400 mt-1">Autonomous Student Support Desk</div>
          </div>
        </div>

        <div className="relative z-10 space-y-8 my-auto">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full bg-white/10 text-indigo-200 border border-white/10">
              <ShieldCheck className="w-3.5 h-3.5" />
              27/27 Real-Pipeline Checks Passing
            </span>
            <h1 className="text-3xl font-semibold tracking-tight leading-tight mt-4">
              Calm, auditable AI triage for student support teams.
            </h1>
            <p className="text-sm text-zinc-400 mt-3 leading-relaxed max-w-md">
              Built on a strict separation of concerns: AI extracts intent, deterministic policy decides routing, and humans approve sensitive actions.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3.5">
            {HIGHLIGHTS.map((h) => {
              const Icon = h.icon;
              return (
                <div key={h.title} className="flex items-start gap-3">
                  <div className="w-7 h-7 rounded-lg bg-white/10 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-3.5 h-3.5 text-indigo-300" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-white">{h.title}</div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">{h.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative z-10 text-[11px] text-zinc-500">
          Fictional hackathon prototype · No real payment or account operations
        </div>
      </div>

      {/* Right Sign-In Form */}
      <div className="flex-1 flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 lg:hidden">
            <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white text-xs font-bold flex items-center justify-center">
              R
            </div>
            <span className="text-sm font-semibold">ResolveAI</span>
          </div>
          <div className="ml-auto">
            <button
              type="button"
              onClick={onToggleTheme}
              className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors"
              title="Toggle light/dark theme"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="w-full max-w-sm mx-auto animate-fade-in">
          <h2 className="text-2xl font-semibold tracking-tight">Sign in</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Enter your ResolveAI workspace credentials or pick a demo role below.
          </p>

          {/* 1-click Demo Role Pills */}
          <div className="mt-5">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400 mb-2">
              Quick Demo Accounts
            </div>
            <div className="grid grid-cols-3 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => fillDemo(acc)}
                  className={`text-xs font-medium px-2.5 py-2 rounded-lg border transition-all hover:scale-[1.01] ${acc.badge}`}
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Email
              </label>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="reviewer@resolveai.edu"
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-shadow"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPass ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 pl-3 pr-9 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-shadow"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
                  title={showPass ? "Hide password" : "Show password"}
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-lg px-3 py-2">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium px-4 py-2.5 transition-colors shadow-sm shadow-indigo-500/20"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  Sign in to ResolveAI
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <p className="text-[11px] text-zinc-400 text-center mt-5">
            Demo password pre-filled when clicking a role above.
          </p>
        </div>

        <div className="text-[11px] text-zinc-400 text-center">
          Sessions are scrypt-verified &amp; in-memory for this hackathon demo.
        </div>
      </div>
    </div>
  );
}
