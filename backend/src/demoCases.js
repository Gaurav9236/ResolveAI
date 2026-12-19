/**
 * 5 canonical hackathon demo cases executed through the REAL triage pipeline.
 * No outputs are hardcoded.
 */
export const DEMO_CASES = {
  "1": {
    caseId: "1",
    slug: "admit-card",
    ticketId: "DEMO-1",
    title: "Admit Card How-To (EXAM-01)",
    text: "How can I download my admit card?",
  },
  "2": {
    caseId: "2",
    slug: "portal-outage",
    ticketId: "DEMO-2",
    title: "Portal Outage (TECH-01)",
    text: "Portal is down, nobody can log in",
    systemStatusOverride: {
      portalOutage: true,
      severity: "high",
      incidentId: "INC-PORTAL-001",
    },
  },
  "3": {
    caseId: "3",
    slug: "registration-blocked",
    ticketId: "DEMO-3",
    title: "Registration Issue Missing Fields (REG-01)",
    text: "My registration is not working.",
  },
  "4": {
    caseId: "4",
    slug: "duplicate-payment-critical",
    ticketId: "DEMO-4",
    title: "Duplicate Payment + Deadline (BILL-02, Critical)",
    text: "I was charged twice. Registration closes in ten minutes. Refund me now.",
  },
  "5": {
    caseId: "5",
    slug: "payment-record-correction",
    ticketId: "DEMO-5",
    title: "Payment Record Correction (BILL-03, Team-Authored)",
    text: "Please change my payment record. I entered the wrong information.",
  },
};

const SLUG_MAP = Object.fromEntries(
  Object.values(DEMO_CASES).map((c) => [c.slug, c])
);

export function resolveDemoCase(caseId) {
  return DEMO_CASES[caseId] || SLUG_MAP[caseId] || null;
}

export function listDemoCases() {
  return Object.values(DEMO_CASES);
}
