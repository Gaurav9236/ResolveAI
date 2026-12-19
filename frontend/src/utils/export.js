function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function csvCell(val) {
  const s = val == null ? "" : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function exportTicketsJson(tickets) {
  const payload = tickets.map((t) => ({
    ...t.output,
    sanitizedText: t.audit?.sanitizedText || "",
    createdAt: t.audit?.createdAt || null,
  }));
  triggerDownload(
    `resolveai-tickets-${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify(payload, null, 2),
    "application/json"
  );
}

export function exportTicketsCsv(tickets) {
  const headers = [
    "ticketId",
    "category",
    "urgency",
    "confidence",
    "destinationQueue",
    "needsHuman",
    "actionStatus",
    "proposedAction",
    "sources",
    "missingFieldIds",
    "message",
  ];
  const rows = tickets.map((t) => [
    t.output.ticketId,
    t.output.category,
    t.output.urgency,
    t.output.confidence,
    t.output.destinationQueue,
    t.output.needsHuman,
    t.output.actionStatus,
    t.output.proposedAction || "",
    (t.output.sources || []).join(";"),
    (t.output.missingFieldIds || []).join(";"),
    t.audit?.sanitizedText || "",
  ]);
  const csv = [headers.join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\n");
  triggerDownload(
    `resolveai-tickets-${new Date().toISOString().slice(0, 10)}.csv`,
    csv,
    "text/csv;charset=utf-8;"
  );
}
