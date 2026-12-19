import React from "react";
import { BookOpen, AlertCircle } from "lucide-react";

export default function ConfigView({ config }) {
  if (!config) return null;
  const articles = config.kb?.articles || [];
  const fields = Object.values(config.requiredFields?.fields || {});

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 p-6">
        <div className="flex items-center gap-2 mb-4">
          <BookOpen className="w-5 h-5 text-indigo-600" />
          <h2 className="text-lg font-semibold text-slate-900">
            Knowledge Base Articles (`/shared/config/kb.json`)
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {articles.map((a) => (
            <div
              key={a.id}
              className={`rounded-lg border p-4 ${
                a.teamAuthored
                  ? "border-indigo-300 bg-indigo-50/40"
                  : "border-slate-200 bg-slate-50/40"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
                    {a.id}
                  </span>
                  <span className="text-sm font-semibold text-slate-900">{a.title}</span>
                </div>
                {a.teamAuthored && (
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                    Team-Authored
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">{a.policy}</p>
              <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                  routeTo: <strong>{a.routeTo}</strong>
                </span>
                <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                  requiresHuman: <strong>{String(a.requiresHuman)}</strong>
                </span>
                <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                  sensitive: <strong>{String(a.sensitive)}</strong>
                </span>
              </div>
              {a.requiredFields.length > 0 && (
                <div className="mt-2 text-[11px] text-slate-500">
                  Required: <span className="font-mono">{a.requiredFields.join(", ")}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-6">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">
          Required Field Prompts (`/shared/config/required-fields.json`)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-4 font-medium">Field ID</th>
                <th className="py-2 pr-4 font-medium">Prompt Question</th>
                <th className="py-2 font-medium">Flags</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {fields.map((f) => (
                <tr key={f.id}>
                  <td className="py-2 pr-4 font-mono text-slate-900">{f.id}</td>
                  <td className="py-2 pr-4 text-slate-700">{f.question}</td>
                  <td className="py-2 text-slate-500">
                    {f.optional ? "optional" : "required"}
                    {f.sensitive ? ", sensitive" : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 flex items-start gap-2 text-xs text-amber-900">
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          <strong>BILL-03 (Payment Record Correction)</strong> is our team-authored fictional policy addition. All data in this application is synthetic.
        </span>
      </div>
    </div>
  );
}
