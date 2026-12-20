import React, { useEffect, useState } from "react";
import { Search, ThumbsUp, ThumbsDown, PlusCircle, BookOpen, ArrowLeft } from "lucide-react";
import { api } from "../api.js";

const CATEGORIES = ["all", "billing", "registration", "examination", "scholarship", "technical", "account_access"];

export default function HelpCenterView({ onRaiseWithPrefill }) {
  const [articles, setArticles] = useState([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [selected, setSelected] = useState(null);
  const [helpfulVote, setHelpfulVote] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.searchKb(search, category);
        if (active) setArticles(res.articles || []);
      } finally {
        if (active) setLoading(false);
      }
    }, 180);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [search, category]);

  if (selected) {
    const steps = selected.studentGuidance?.steps || [];
    const note = selected.studentGuidance?.note || "";
    const vote = helpfulVote[selected.id];

    return (
      <div className="max-w-2xl space-y-5">
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Help Center
        </button>

        <div className="card p-6 space-y-5">
          <div>
            <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
              {selected.id} · {selected.category.replaceAll("_", " ")}
            </span>
            <h2 className="text-xl font-semibold mt-2">{selected.title}</h2>
          </div>

          {steps.length > 0 && (
            <ol className="list-decimal list-inside space-y-2 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
              {steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          )}

          {note && (
            <p className="text-xs text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3.5">
              {note}
            </p>
          )}

          <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-zinc-500">Was this helpful?</span>
              <button
                type="button"
                aria-label="Yes, helpful"
                onClick={() => setHelpfulVote((p) => ({ ...p, [selected.id]: "up" }))}
                className={`p-1.5 rounded-full border transition-colors ${
                  vote === "up"
                    ? "bg-emerald-600 text-white border-emerald-600"
                    : "border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                }`}
              >
                <ThumbsUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Not helpful"
                onClick={() => setHelpfulVote((p) => ({ ...p, [selected.id]: "down" }))}
                className={`p-1.5 rounded-full border transition-colors ${
                  vote === "down"
                    ? "bg-rose-600 text-white border-rose-600"
                    : "border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                }`}
              >
                <ThumbsDown className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onRaiseWithPrefill?.(`I still need help with: ${selected.title}.`)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-full bg-[#1C1D20] text-white dark:bg-white dark:text-zinc-900"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              Still need help? Raise a ticket
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="card p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search help articles (admit card, fee, login...)"
            aria-label="Search help articles"
            className="w-full pl-10 pr-4 py-2 rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none focus:ring-2 focus:ring-zinc-400"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`text-[11px] font-medium px-3 py-1.5 rounded-full capitalize transition-colors ${
                category === c
                  ? "bg-[#1C1D20] text-white dark:bg-white dark:text-zinc-900"
                  : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200"
              }`}
            >
              {c.replaceAll("_", " ")}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-[22px] bg-zinc-200/70 dark:bg-zinc-800/70" />
          ))}
        </div>
      ) : articles.length === 0 ? (
        <div className="card p-10 text-center space-y-3">
          <BookOpen className="w-8 h-8 text-zinc-300 mx-auto" />
          <p className="text-sm text-zinc-500">No help articles match your search.</p>
          <button
            type="button"
            onClick={() => onRaiseWithPrefill?.(search)}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-4 py-2 rounded-full bg-[#1C1D20] text-white dark:bg-white dark:text-zinc-900"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Raise a ticket instead
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {articles.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setSelected(a)}
              className="card p-5 text-left hover:border-zinc-400 transition-all space-y-2"
            >
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                  {a.id}
                </span>
                <span className="text-[11px] capitalize text-zinc-400">
                  {a.category.replaceAll("_", " ")}
                </span>
              </div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{a.title}</h3>
              <p className="text-xs text-zinc-500 line-clamp-2">
                {a.studentGuidance?.steps?.[0] || a.studentGuidance?.note}
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
