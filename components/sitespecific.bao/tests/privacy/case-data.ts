import { entityFixtures, narrative } from "../../../../tests/privacy/ledger-data";
export { narrative };

/** Fictional identities only; no live records are used in browser verification. */
export const cobraFixture = {
  id: "cobra-fixture", coveredPersonWorkerId: "covered-worker", subscriberWorkerId: "subscriber-worker",
  coveredPersonName: "Casey Lancaster", subscriberName: "Morgan Lancaster",
  statusName: "Open", statusClosed: false, qualifyingEventName: "Termination",
  source: "manual", relationship: "Child", paymentStatus: "Unpaid",
};
export const caseFixtures = entityFixtures.map(entity => ({
  ...entity, assigneeName: "Staff", assigneeUserId: "staff", statusId: "open", statusName: "Open",
  statusClosed: false, caseTypeId: "general", caseTypeName: "General case",
  createdAt: "2026-10-01T12:00:00", deadlineYmd: "2026-12-01", workflowStep: null,
  notes: [{ id: "note", subject: narrative, body: narrative, timestamp: "2026-10-01T12:00:00", typeName: "Note" }],
  letters: [], grantedExemptions: null, denialReasonEligibilityPluginIds: [],
}));
