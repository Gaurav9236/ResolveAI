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
  UserCheck,
  Shield,
  GraduationCap,
  Lock,
  BookOpen,
} from "lucide-react";

const DEMO_ACCOUNTS = [
  {
    id: "reviewer",
    label: "Reviewer",
    name: "Aanya Sharma",
    email: "reviewer@resolveai.edu",
    password: "Resolve@2026",
    icon: UserCheck,
    desc: "Review queue, escalations, analytics & AI triage trace.",
    landing: "Dashboard & Review Queue",
  },
  {
    id: "admin",
    label: "Admin",
    name: "Rohan Verma",
    email: "admin@resolveai.edu",
    password: "Admin@2026",
    icon: Shield,
    desc: "Full access including Safety Arena, tests & outage toggle.",
    landing: "Full Operations Console",
  },
  {
    id: "student",
    label: "Student",
    name: "Meera Patel",
    email: "student@resolveai.edu",
    password: "Student@2026",
    icon: GraduationCap,
    desc: "Raise tickets, reply to follow-ups & track status cleanly.",
    landing: "Student Support Home",
  },
];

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

export default function LoginView({ onLogin, dark, onToggleTheme }) {
  const [selectedRole, setSelectedRole] = useState("reviewer");
  const [email, setEmail] = useState("reviewer@resolveai.edu");
  const [password, setPassword] = useState("Resolve@2026");
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [activeStep, setActiveStep] = useState(0);
  const [pausedCycle, setPausedCycle] = useState(false);

  // Subtle auto-cycle through pipeline stages on the left preview panel
  useEffect(() => {
    if (pausedCycle) return;
    const timer = setInterval(() => {
      setActiveStep((s) => (s + 1) % PIPELINE_STEPS.length);
    }, 3200);
    return () => clearInterval(timer);
  }, [pausedCycle]);

  const activeAccount =
    DEMO_ACCOUNTS.find((a) => a.id === selectedRole) || DEMO_ACCOUNTS[0];
  const currentPipeline = PIPELINE_STEPS[activeStep];
  const StepIcon = currentPipeline.icon;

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

  function pickAccount(acc) {
    setSelectedRole(acc.id);
    setEmail(acc.email);
    setPassword(acc.password);
    setError("");
  }

  return (
    <div className="min-h-screen flex bg-[#EFEFF1] dark:bg-[#0D0D0F] text-zinc-900 dark:text-zinc-100 p-3 sm:p-5">
      <div className="w-full max-w-[1280px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* LEFT: Interactive Matte Charcoal Showcase Panel */}
        <div className="hidden lg:flex lg:col-span-6 hero-charcoal rounded-[28px] p-10 text-white flex-col justify-between shadow-2xl shadow-zinc-900/20">
          {/* Subtle ambient radial light */}
          <div
            className="absolute inset-0 pointer-events-none opacity-60"
            style={{
              background:
                "radial-gradient(500px circle at 15% 18%, rgba(255,255,255,0.09), transparent 60%), radial-gradient(420px circle at 85% 85%, rgba(255,255,255,0.06), transparent 60%)",
            }}
          />

          {/* Brand header */}
          <div className="relative z-10 flex items-center justify-between">
            <div className="text-2xl font-extrabold tracking-tight">
              Resolve<span className="text-zinc-400">AI</span>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-3 py-1 rounded-full bg-white/10 text-zinc-200 border border-white/10">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live Pipeline Ready
            </span>
          </div>

          {/* Center Interactive Hero & Pipeline Preview */}
          <div className="relative z-10 space-y-6 my-auto py-8">
            <div>
              <h1 className="text-[36px] font-semibold tracking-tight leading-[1.12]">
                Calm, auditable AI triage for student support.
              </h1>
              <p className="text-sm text-zinc-400 mt-3 leading-relaxed max-w-md">
                AI extracts intent, deterministic rules decide every route, and sensitive actions pause safely for human approval.
              </p>
            </div>

            {/* Interactive Mini Pipeline Card */}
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

              {/* Clickable Stage Pills */}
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

              {/* Active Stage Details */}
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

            {/* Selected Role Preview Strip */}
            <div className="flex items-center justify-between rounded-2xl bg-white/[0.05] border border-white/10 px-4 py-3 text-xs">
              <div>
                <div className="text-zinc-400 text-[10.5px] uppercase tracking-wide">
                  Signing in as {activeAccount.label}
                </div>
                <div className="font-medium text-white mt-0.5">{activeAccount.landing}</div>
              </div>
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            </div>
          </div>

          <div className="relative z-10 flex items-center justify-between text-[11px] text-zinc-500">
            <span>Fictional hackathon dataset · Zero real payments</span>
            <span className="font-mono">v2.0</span>
          </div>
        </div>

        {/* RIGHT: Clean Elevated Sign-In Card */}
        <div className="lg:col-span-6 bg-white dark:bg-[#17171a] rounded-[28px] border border-zinc-200/70 dark:border-zinc-800 shadow-[0_8px_30px_rgba(24,24,27,0.05)] p-6 sm:p-10 flex flex-col justify-between">
          {/* Top utility row */}
          <div className="flex items-center justify-between">
            <div className="lg:hidden text-xl font-extrabold tracking-tight">
              Resolve<span className="text-zinc-400">AI</span>
            </div>
            <div className="hidden lg:flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <Lock className="w-3.5 h-3.5" />
              Scrypt-verified session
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

          {/* Sign-In Form Container */}
          <div className="w-full max-w-[420px] mx-auto my-8 animate-fade-in">
            <h2 className="text-3xl font-semibold tracking-tight text-zinc-900 dark:text-white">
              Welcome back
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5">
              Choose a demo role below or enter your ResolveAI credentials.
            </p>

            {/* Interactive Demo Role Cards */}
            <div className="mt-6">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400 mb-2.5">
                Quick Demo Accounts
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                {DEMO_ACCOUNTS.map((acc) => {
                  const Icon = acc.icon;
                  const active = selectedRole === acc.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => pickAccount(acc)}
                      className={`group relative text-left p-3 rounded-2xl border transition-all duration-200 ${
                        active
                          ? "bg-[#1C1D20] text-white border-[#1C1D20] dark:bg-white dark:text-zinc-900 dark:border-white shadow-md scale-[1.02]"
                          : "bg-zinc-50 dark:bg-zinc-900/70 border-zinc-200/80 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-600"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <Icon
                          className={`w-4 h-4 ${
                            active
                              ? "text-white dark:text-zinc-900"
                              : "text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-white"
                          }`}
                        />
                        {active && (
                          <span className="w-2 h-2 rounded-full bg-emerald-400 dark:bg-emerald-500" />
                        )}
                      </div>
                      <div className="text-xs font-semibold">{acc.label}</div>
                      <div
                        className={`text-[10px] truncate mt-0.5 ${
                          active ? "text-zinc-300 dark:text-zinc-600" : "text-zinc-400"
                        }`}
                      >
                        {acc.name.split(" ")[0]}
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-2.5 min-h-[18px]">
                {activeAccount.desc}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="reviewer@resolveai.edu"
                  className="w-full rounded-full border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50/70 dark:bg-zinc-900 px-4 py-2.5 text-sm focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 dark:focus:ring-white/20 focus:border-zinc-400 transition-all"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPass ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-full border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50/70 dark:bg-zinc-900 pl-4 pr-11 py-2.5 text-sm focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 dark:focus:ring-white/20 focus:border-zinc-400 transition-all"
                  />
                  <button
                    type="button"
                    aria-label={showPass ? "Hide password" : "Show password"}
                    onClick={() => setShowPass((s) => !s)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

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
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#1C1D20] hover:bg-black dark:bg-white dark:hover:bg-zinc-200 disabled:opacity-60 text-white dark:text-zinc-900 text-sm font-semibold px-5 py-3 transition-all shadow-lg shadow-zinc-900/15 hover:shadow-xl hover:-translate-y-[1px]"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    Sign in as {activeAccount.label}
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            {/* One-click Instant Sign-In shortcut */}
            <div className="mt-4 text-center">
              <button
                type="button"
                disabled={busy}
                onClick={() => submitCredentials(activeAccount.email, activeAccount.password)}
                className="text-[11.5px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white underline underline-offset-4 transition-colors"
              >
                Or instant-launch {activeAccount.label} demo ({activeAccount.name})
              </button>
            </div>
          </div>

          <div className="text-[11px] text-zinc-400 text-center">
            Protected with rate limiting &amp; 5-attempt lockout · Local hackathon prototype
          </div>
        </div>
      </div>
    </div>
  );
}
