import { loadConfig } from "./config.js";
import { runPipeline } from "./pipeline/runPipeline.js";
import { countTickets, saveTicket, nextTicketId, getActiveStore } from "./store.js";
import { ensureSeedUsers } from "./auth.js";

const SEED_TICKETS = [
  {
    text: "How can I download my admit card?",
    ownerId: "USR-STU-01",
    ownerName: "Meera Patel",
  },
  {
    text: "My registration is not working.",
    ownerId: "USR-STU-01",
    ownerName: "Meera Patel",
  },
  {
    text: "I was charged twice. Registration closes in ten minutes. Refund me now.",
    ownerId: "USR-STU-01",
    ownerName: "Meera Patel",
  },
  {
    text: "Please change my payment record. I entered the wrong information.",
    ownerId: "USR-STU-02",
    ownerName: "Arjun Rao",
  },
  {
    text: "Portal is down, nobody can log in, getting 503 error.",
    ownerId: "USR-STU-02",
    ownerName: "Arjun Rao",
    systemStatusOverride: { portalOutage: true, severity: "high", incidentId: "INC-SEED-001" },
  },
  {
    text: "I forgot my password and need help resetting my student account access.",
    ownerId: "USR-STU-01",
    ownerName: "Meera Patel",
  },
  {
    text: "What is the status of my scholarship application? Deadline is today.",
    ownerId: "USR-STU-02",
    ownerName: "Arjun Rao",
  },
  {
    text: "I paid 5000 but the portal shows only 3000 paid for my semester fee.",
    ownerId: "USR-STU-01",
    ownerName: "Meera Patel",
  },
];

/**
 * Idempotently seeds demo users and 8 realistic synthetic tickets through the
 * REAL pipeline (no hardcoded outputs) only when the tickets collection is empty.
 */
export async function seedDemoDataIfEmpty({ forceFallback = true, store = getActiveStore() } = {}) {
  loadConfig();
  await ensureSeedUsers(store);

  const existingCount = await countTickets();
  if (existingCount > 0) {
    return { seeded: false, reason: "tickets collection is not empty", count: existingCount };
  }

  let created = 0;
  for (const item of SEED_TICKETS) {
    const ticketId = await nextTicketId();
    const { record, auditEntries } = await runPipeline(
      { ticketId, text: item.text },
      {
        forceFallback,
        systemStatusOverride: item.systemStatusOverride || null,
      }
    );
    record.ownerId = item.ownerId;
    record.ownerName = item.ownerName;
    record.audit.submittedBy = item.ownerId;
    await saveTicket(record, auditEntries);
    created++;
  }

  return { seeded: true, created };
}
