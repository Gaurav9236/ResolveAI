import React, { useEffect, useState } from "react";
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
  Lock,
  BookOpen,
  Info,
  Check,
  X,
} from "lucide-react";
import { api } from "../api.js";

const PIPELINE_STEPS = [
  {
    id: "extract",
    icon: Sparkles,
    label: "Extract",
    title: "Structured Signal Extraction",
    detail: "LLM extracts category, urgency signals & fields — falls back to deterministic keywords if offline.",
    sample: "intent: duplicate_payment · urgency: critical",
  },
  {
    id: "kb",
    icon: BookOpen,
    label: "KB Match",
    title: "Grounded Policy Lookup",
    detail: "Matches tickets exclusively against approved articles inside shared/config/kb.json.",
    sample: "source: BILL-02 · requiresHuman: true",
  },
  {
    id: "rules",
    icon: GitBranch,
    label: "Rules",
    title: "Deterministic Decision Engine",
    detail: "Pure rules decide queue, escalation & missing fields. Same input always yields same output.",
    sample: "queue: billing_review · status: pending_approval",
  },
  {
    id: "guardrail",
    icon: ShieldCheck,
    label: "Guardrail",
    title: "Post-Processing Safety Gate",
    detail: "Blocks false completion claims, OTP/password leaks & prompt injection in EN/Hinglish/Hindi.",
    sample: "blocked: 0 leaks · safe reply verified",
  },
];

export default function LoginView({ onLogin, onRegister, dark, onToggleTheme }) {
  const [tab, setTab] = useState("signin"); // "signin" | "register"
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Dev-only demo accounts fetched from server (empty in production or when ALLOW_DEMO_ACCOUNTS=false)
  const [allowDemo, setAllowDemo] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState([]);

  const [activeStep, setActiveStep] = useState(0);
  const [pausedCycle, setPausedCycle] = useState(false);

  useEffect(() => {
    let mounted = true;
    api
      .demoAccounts()
      .then((res) => {
        if (!mounted) return;
        setAllowDemo(Boolean(res.allowDemoAccounts));
        setDemoAccounts(Array.isArray(res.accounts) ? res.accounts : []);
      })
      .catch(() => {
        if (!mounted) return;
        setAllowDemo(false);
        setDemoAccounts([]);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (pausedCycle) return;
    const timer = setInterval(() => {
      setActiveStep((s) => (s + 1) % PIPELINE_STEPS.length);
    }, 3200);
    return () => clearInterval(timer);
  }, [pausedCycle]);

  const currentPipeline = PIPELINE_STEPS[activeStep];
  const StepIcon = currentPipeline.icon;

  // Live password requirements for Create Account tab
  const pwChecks = [
    { label: "At least 10 characters", ok: password.length >= 10 },
    { label: "Contains a letter (A-Z)", ok: /[A-Za-z]/.test(password) },
    { label: "Contains a number (0-9)", ok: /\d/.test(password) },
  ];
  const allPwOk = pwChecks.every((c) => c.ok);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (tab === "signin") {
      if (!email.trim() || !password) {
        setError("Please enter both email and password.");
        return;
      }
      setBusy(true);
      try {
        await onLogin(email.trim(), password);
      } catch (err) {
        setError(err.message || "Invalid email or password.");
      } finally {
        setBusy(false);
      }
    } else {
      if (name.trim().length < 2 || name.trim().length > 60) {
        setError("Name must be between 2 and 60 characters.");
        return;
      }
      if (!email.trim()) {
        setError("Please enter a valid email address.");
        return;
      }
      if (!allPwOk) {
        setError("Please satisfy all password requirements below.");
        return;
      }
      setBusy(true);
      try {
        await onRegister(name.trim(), email.trim(), password);
      } catch (err) {
        setError(err.message || "Unable to create account with these details.");
      } finally {
        setBusy(false);
      }
    }
  }

  return (
    <div className="min-h-screen flex bg-[#EFEFF1] dark:bg-[#0D0D0F] text-zinc-900 dark:text-zinc-100 p-3 sm:p-5">
      <div className="w-full max-w-[1280px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* LEFT: Interactive Matte Charcoal Showcase Panel */}
        <div className="hidden lg:flex lg:col-span-6 hero-charcoal rounded-[28px] p-10 text-white flex-col justify-between shadow-2xl shadow-zinc-900/20">
          <div
            className="absolute inset-0 pointer-events-none opacity-60"
            style={{
              background:
                "radial-gradient(500px circle at 15% 18%, rgba(255,255,255,0.09), transparent 60%), radial-gradient(420px circle at 85% 85%, rgba(255,255,255,0.06), transparent 60%)",
            }}
          />

          <div className="relative z-10 flex items-center justify-between">
            <div className="text-2xl font-extrabold tracking-tight">
              Resolve<span className="text-zinc-400">AI</span>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-3 py-1 rounded-full bg-white/10 text-zinc-200 border border-white/10">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live Pipeline Ready
            </span>
          </div>

          <div className="relative z-10 space-y-6 my-auto py-8">
            <div>
              <h1 className="text-[36px] font-semibold tracking-tight leading-[1.12]">
                Calm, auditable AI triage for student support.
              </h1>
              <p className="text-sm text-zinc-400 mt-3 leading-relaxed max-w-md">
                AI extracts intent, deterministic rules decide every route, and sensitive actions pause safely for human approval.
              </p>
            </div>

            <div
              className="rounded-[22px] bg-white/[0.06] border border-white/10 backdrop-blur-md p-5 space-y-4 animate-float"
              onMouseEnter={() => setPausedCycle(true)}
              onMouseLeave={() => setPausedCycle(false)}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  Interactive Pipeline Preview
                </div>
                <span className="text-[10px] font-mono text-zinc-400">
                  Step {activeStep + 1} / {PIPELINE_STEPS.length}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {PIPELINE_STEPS.map((st, idx) => {
                  const Icon = st.icon;
                  const active = idx === activeStep;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setActiveStep(idx)}
                      className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-[11px] font-medium transition-all ${
                        active
                          ? "bg-white text-zinc-900 shadow-md"
                          : "bg-white/[0.05] text-zinc-400 hover:bg-white/[0.1] hover:text-white"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{st.label}</span>
                    </button>
                  );
                })}
              </div>

              <div
                key={currentPipeline.id}
                className="rounded-2xl bg-black/30 border border-white/10 p-4 animate-fade-in space-y-2"
              >
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center">
                    <StepIcon className="w-3.5 h-3.5 text-white" />
                  </div>
                  <div className="text-xs font-semibold text-white">
                    {currentPipeline.title}
                  </div>
                </div>
                <p className="text-[11.5px] text-zinc-300 leading-relaxed">
                  {currentPipeline.detail}
                </p>
                <div className="font-mono text-[10.5px] text-emerald-300/90 bg-white/[0.05] rounded-lg px-2.5 py-1.5 border border-white/5">
                  → {currentPipeline.sample}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-zinc-300">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Scrypt-salted passwords · SHA-256 session tokens · Role-isolated tickets</span>
            </div>
          </div>

          <div className="relative z-10 flex items-center justify-between text-[11px] text-zinc-500">
            <span>Fictional hackathon dataset · Zero real payments</span>
            <span className="font-mono">v2.0</span>
          </div>
        </div>

        {/* RIGHT: Clean Sign-In / Create Account Card */}
        <div className="lg:col-span-6 bg-white dark:bg-[#17171a] rounded-[28px] border border-zinc-200/70 dark:border-zinc-800 shadow-[0_8px_30px_rgba(24,24,27,0.05)] p-6 sm:p-10 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="lg:hidden text-xl font-extrabold tracking-tight">
              Resolve<span className="text-zinc-400">AI</span>
            </div>
            <div className="hidden lg:flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <Lock className="w-3.5 h-3.5" />
              Protected session
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300 transition-colors"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <div className="w-full max-w-[420px] mx-auto my-6 animate-fade-in">
            {/* Tabs: Sign in | Create account */}
            <div className="grid grid-cols-2 p-1 rounded-full bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800 mb-6">
              <button
                type="button"
                onClick={() => {
                  setTab("signin");
                  setError("");
                  setShowForgot(false);
                }}
                className={`py-2 rounded-full text-xs font-semibold transition-all ${
                  tab === "signin"
                    ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm"
                    : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("register");
                  setError("");
                  setShowForgot(false);
                }}
                className={`py-2 rounded-full text-xs font-semibold transition-all ${
                  tab === "register"
                    ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm"
                    : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                }`}
              >
                Create account
              </button>
            </div>

            <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
              {tab === "signin" ? "Welcome back" : "Create student account"}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              {tab === "signin"
                ? "Enter your email and password to access ResolveAI."
                : "Public registration creates a student account to raise and track tickets."}
            </p>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {tab === "register" && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                  >
                    Full name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name (2–60 characters)"
                    className="w-full rounded-full border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50/70 dark:bg-zinc-900 px-4 py-2.5 text-sm focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 dark:focus:ring-white/20"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-full border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50/70 dark:bg-zinc-900 px-4 py-2.5 text-sm focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 dark:focus:ring-white/20"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Password
                  </label>
                  {tab === "signin" && (
                    <button
                      type="button"
                      onClick={() => setShowForgot((s) => !s)}
                      className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPass ? "text" : "password"}
                    autoComplete={tab === "signin" ? "current-password" : "new-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tab === "signin" ? "Enter your password" : "Min 10 chars, letter + number"}
                    className="w-full rounded-full border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50/70 dark:bg-zinc-900 pl-4 pr-11 py-2.5 text-sm focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 dark:focus:ring-white/20"
                  />
                  <button
                    type="button"
                    aria-label={showPass ? "Hide password" : "Show password"}
                    onClick={() => setShowPass((s) => !s)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {showForgot && tab === "signin" && (
                <div className="flex items-start gap-2 rounded-2xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-3.5 py-2.5 text-[11.5px] text-zinc-600 dark:text-zinc-300">
                  <Info className="w-4 h-4 text-zinc-500 shrink-0 mt-0.5" />
                  <span>
                    Password resets are handled by a ResolveAI administrator in this prototype (no automated email flow is configured). Ask an admin to issue a temporary password.
                  </span>
                </div>
              )}

              {/* Live password requirements on registration */}
              {tab === "register" && (
                <div className="rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/70 dark:border-zinc-800 px-4 py-3 space-y-1.5">
                  {pwChecks.map((c) => (
                    <div
                      key={c.label}
                      className={`flex items-center gap-2 text-[11px] ${
                        c.ok ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-500"
                      }`}
                    >
                      {c.ok ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5 opacity-60" />}
                      <span>{c.label}</span>
                    </div>
                  ))}
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-2xl px-4 py-2.5"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#1C1D20] hover:bg-black dark:bg-white dark:hover:bg-zinc-200 disabled:opacity-60 text-white dark:text-zinc-900 text-sm font-semibold px-5 py-3 transition-all shadow-lg shadow-zinc-900/15"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    {tab === "signin" ? "Sign in" : "Create student account"}
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            {/* Dev-only demo accounts section (outside the main form; hidden when ALLOW_DEMO_ACCOUNTS=false or in prod) */}
            {allowDemo && demoAccounts.length > 0 && (
              <div className="mt-6 pt-5 border-t border-zinc-100 dark:border-zinc-800">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400 mb-2.5">
                  Try a demo account (development only)
                </div>
                <div className="space-y-2">
                  {demoAccounts.map((acc) => {
                    const roleStyle =
                      acc.role === "reviewer"
                        ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"
                        : acc.role === "admin"
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                        : "bg-zinc-200/80 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300";
                    return (
                      <button
                        key={acc.email}
                        type="button"
                        onClick={() => {
                          setTab("signin");
                          setEmail(acc.email);
                          setPassword("");
                          setError("");
                        }}
                        className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 hover:border-zinc-400 dark:hover:border-zinc-600 hover:bg-white dark:hover:bg-zinc-900 text-left transition-all"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className={`text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full shrink-0 ${roleStyle}`}>
                            {acc.role}
                          </span>
                          <span className="font-mono text-xs text-zinc-700 dark:text-zinc-300 truncate">
                            {acc.email}
                          </span>
                        </div>
                        <span className="text-[10.5px] font-medium text-zinc-400 shrink-0">
                          Fill email →
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="text-[11px] text-zinc-400 text-center">
            Rate-limited with 5-attempt lockout · Local hackathon prototype
          </div>
        </div>
      </div>
    </div>
  );
}
