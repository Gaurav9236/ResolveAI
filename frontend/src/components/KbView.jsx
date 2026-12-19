import React from "react";
import { BookOpen, AlertCircle } from "lucide-react";

export default function KbView({ kb }) {
  const articles = kb?.articles || [];
  const fields = Object.values(kb?.requiredFields?.fields || {});

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {articles.map((a) => (
          <div key={a.id} className="card p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
                  {a.id}
                </span>
                <h3 className="text-sm font-semibold">{a.title}</h3>
              </div>
              {a.teamAuthored && (
                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/20">
                  Team-Authored
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-2.5 leading-relaxed">
              {a.policy}
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
              <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 font-mono">
                {a.routeTo}
              </span>
              <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800">
                human: {String(a.requiresHuman)}
              </span>
              <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800">
                sensitive: {String(a.sensitive)}
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="card p-5">
        <div className="flex items-center gap-2 mb-3">
          <BookOpen className="w-4 h-4 text-indigo-600" />
          <h3 className="text-sm font-semibold">Required Field Prompts</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                <th className="py-2 pr-4 font-medium">Field ID</th>
                <th className="py-2 pr-4 font-medium">Question Prompt</th>
                <th className="py-2 font-medium">Flags</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {fields.map((f) => (
                <tr key={f.id}>
                  <td className="py-2.5 pr-4 font-mono">{f.id}</td>
                  <td className="py-2.5 pr-4 text-zinc-600 dark:text-zinc-300">{f.question}</td>
                  <td className="py-2.5 text-zinc-500">
                    {f.optional ? "optional" : "required"}
                    {f.sensitive ? ", sensitive" : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/20 rounded-xl p-3.5">
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          <strong>BILL-03 (Payment Record Correction)</strong> is our team-authored fictional policy addition.
        </span>
      </div>
    </div>
  );
}
