import type { SystemHelpEntry } from "../../../../../server/help/system/index";

const steps = `
<h3>Before you start</h3>
<p>Use this only for two records of the same person. You need staff access and explicit worker.merge permission, even as an administrator. Only you can open your drafts and receipts.</p>
<h3>Review and merge</h3>
<ol>
<li><strong>Workers:</strong> Search by name, Sirius ID or full SSN (with SSN search access). Compare the records. More hours history informs the recommendation. Check a preselected pair carefully. Use <strong>Swap Keep ↔ Remove</strong> to reverse it. <strong>Next</strong> saves the pair. Changing the pair or direction resets decisions.</li>
<li><strong>Identity:</strong> Resolve conflicting identifiers and logins.</li>
<li><strong>Contacts:</strong> Choose which contact details to retain.</li>
<li><strong>Employment &amp; benefits:</strong> Check conflicting work and coverage history.</li>
<li><strong>Reconciliation:</strong> Check proposed ledger corrections and projected balances. Only approved corrections can post.</li>
<li><strong>Review:</strong> Check both workers, decisions, warnings, moves, dropped rows and balances. Return to unresolved sections or fix blocking issues first. Warnings alone do not prevent approval. <strong>Next</strong> approves the displayed plan without merging.</li>
<li><strong>Confirm:</strong> This permanently removes the duplicate and cannot be undone. Check the final decisions and corrections, enter a required reason and select the red <strong>Merge</strong> button. Next cannot merge records.</li>
<li><strong>Results:</strong> Check the read-only receipt for changes and balances before and after. Use <strong>Technical log</strong> for details. You cannot delete receipts.</li>
</ol>
<h3>Saving and returning</h3>
<p>Empty decision sections are skipped. Choices save immediately to your draft. Use <strong>Undo</strong> to reconsider or continue with unresolved choices until Review. If sources change, return to Workers and select Next to reset decisions and review again.</p>
<p><strong>Save &amp; exit</strong> keeps saved progress, not unsubmitted selections or the reason. Discarding a draft permanently removes its decisions without changing live workers.</p>`;

export const workerMergeHelp: SystemHelpEntry = {
  id: "system:worker-merge",
  paths: ["/workers/merge"],
  audiences: ["staff", "admin"],
  summary: "Start a worker merge, resume or discard your own drafts, or open a completed merge receipt.",
  details: `<p>Select <strong>Start a merge</strong> even if the saved list is empty. For a saved record use <strong>Resume</strong>, <strong>Discard</strong> or <strong>View receipt</strong>. Links from Possible Duplicates and Worker Identity Review open a comparison or resume your existing draft in its saved direction.</p>${steps}`,
};

export const workerMergeWizardHelp: SystemHelpEntry = {
  id: "system:worker-merge-wizard",
  paths: ["/wizards/%"],
  wizardTypes: ["worker_merge"],
  audiences: ["staff", "admin"],
  summary: "Compare duplicate workers, resolve conflicts and review the proposed changes before permanently merging the records.",
  details: steps,
};
