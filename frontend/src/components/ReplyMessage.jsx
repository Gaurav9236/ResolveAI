import React, { useState } from "react";
import { Bot } from "lucide-react";

/**
 * Extracts the first complete sentence without cutting mid-sentence.
 */
function firstSentence(text = "") {
  const flat = String(text).replace(/\s+/g, " ").trim();
  const match = flat.match(/^(.+?[.!?])(\s|$)/);
  return match ? match[1] : flat;
}

/**
 * Safely renders plain-text replies with paragraphs, "• " bullets, and "1. " numbered
 * steps using pure React elements (NEVER dangerouslySetInnerHTML).
 */
export function ReplyBody({ text = "" }) {
  const blocks = String(text || "")
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
      {blocks.map((block, idx) => {
        const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
        const allBullets = lines.length > 0 && lines.every((l) => /^[•*-]\s+/.test(l));
        const allNumbered = lines.length > 0 && lines.every((l) => /^\d+\.\s+/.test(l));

        if (allBullets) {
          return (
            <ul key={idx} className="list-disc list-inside space-y-1 pl-1">
              {lines.map((l, li) => (
                <li key={li}>{l.replace(/^[•*-]\s+/, "")}</li>
              ))}
            </ul>
          );
        }

        if (allNumbered) {
          return (
            <ol key={idx} className="list-decimal list-inside space-y-1 pl-1">
              {lines.map((l, li) => (
                <li key={li}>{l.replace(/^\d+\.\s+/, "")}</li>
              ))}
            </ol>
          );
        }

        // Mixed block: e.g. intro line followed by bullets
        const hasMixed = lines.length > 1 && lines.some((l) => /^[•*-]\s+/.test(l) || /^\d+\.\s+/.test(l));
        if (hasMixed) {
          const intro = lines.filter((l) => !/^[•*-]\s+/.test(l) && !/^\d+\.\s+/.test(l));
          const list = lines.filter((l) => /^[•*-]\s+/.test(l) || /^\d+\.\s+/.test(l));
          const ordered = list.every((l) => /^\d+\.\s+/.test(l));
          const ListTag = ordered ? "ol" : "ul";
          return (
            <div key={idx} className="space-y-1.5">
              {intro.map((p, pi) => (
                <p key={pi}>{p}</p>
              ))}
              <ListTag className={`${ordered ? "list-decimal" : "list-disc"} list-inside space-y-1 pl-1`}>
                {list.map((l, li) => (
                  <li key={li}>{l.replace(/^(?:[•*-]|\d+\.)\s+/, "")}</li>
                ))}
              </ListTag>
            </div>
          );
        }

        // Footer reference line ("Ticket TKT-1001 · Guide BILL-02")
        if (/^Ticket\s+[A-Z0-9-]+/i.test(block)) {
          return (
            <p key={idx} className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 pt-1 border-t border-zinc-200/70 dark:border-zinc-800">
              {block}
            </p>
          );
        }

        return <p key={idx}>{block}</p>;
      })}
    </div>
  );
}

/**
 * Chat-style message bubble from "Support Assistant" with optional compact preview mode.
 */
export default function ReplyMessage({
  text = "",
  authorLabel = "Support Assistant",
  compact = false,
  timestamp = null,
}) {
  const [expanded, setExpanded] = useState(false);
  const full = String(text || "");
  const preview = firstSentence(full);
  const hasMore = compact && full.replace(/\s+/g, " ").trim().length > preview.length + 5;

  return (
    <div className="rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
          <span className="w-6 h-6 rounded-full bg-[#1C1D20] dark:bg-white text-white dark:text-zinc-900 flex items-center justify-center">
            <Bot className="w-3.5 h-3.5" />
          </span>
          {authorLabel}
        </div>
        {timestamp && (
          <span className="text-[10.5px] text-zinc-400">
            {new Date(timestamp).toLocaleString()}
          </span>
        )}
      </div>

      {compact && !expanded ? (
        <div className="space-y-1.5">
          <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">{preview}</p>
          {hasMore && (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Read full reply
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <ReplyBody text={full} />
          {compact && hasMore && (
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="text-xs font-medium text-zinc-500 hover:underline"
            >
              Show less
            </button>
          )}
        </div>
      )}
    </div>
  );
}
