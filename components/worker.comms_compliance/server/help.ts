import type { SystemHelpEntry } from "../../../server/help/system";

export const workerCommsComplianceHelp: SystemHelpEntry = {
  id: "system:worker-comms-compliance",
  paths: ["/workers/comms-compliance"],
  summary: "Find workers with or without matching tagged communications using saved population and communication criteria.",
  details: `
    <h3>Purpose</h3>
    <p>Compare a worker population with recorded communication evidence. Each worker appears once; one communication must meet all selected communication criteria.</p>
    <h3>Before you start</h3>
    <p>You need staff access and the Worker Comms Compliance component enabled. Only admins can create, edit, or delete definitions. Bargaining-unit and representative filters require their corresponding components.<!-- population-prerequisites --></p>
    <h3>How to use this page</h3>
    <ol>
      <li>Choose a saved definition. Admins can use <strong>New definition</strong> to choose population filters, a communication tag, statuses, channel, and sent dates.</li>
      <li>Choose <strong>Everyone</strong>, <strong>With evidence</strong>, or <strong>Missing</strong>. Choices within member statuses are alternatives; different population filters must all match.</li>
      <li>Review the counts and pages.<!-- population-instructions --></li>
    </ol>
    <p>Running this report does not send communications.</p>
    <!-- bulk-handoff -->
    <h3>Results and status meanings</h3>
    <p>The with and without counts sum to the population. Communication sent-date boundaries include both calendar days and affect evidence only. Dates use the site's calendar.<!-- population-calendar --> The newest matching communication is shown.</p>
    <p>Queued is not proof of delivery; offline records are not proof of physical receipt. Other statuses describe recorded communication processing, not proof that a person read a message.</p>
    <h3>Limitations and common problems</h3>
    <p>If a selected option disappears or its component is disabled, the report refuses to run rather than dropping that filter. Ask an admin to edit the definition. Deleting a definition does not delete communications.</p>
  `,
};
