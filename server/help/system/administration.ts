import type { SystemHelpEntry } from "./index";

export const administrationHelp: SystemHelpEntry[] = [
  {
    id: "system:configuration-navigation",
    paths: ["/config", "/config/catalogs", "/config/catalogs/%"],
    summary: "Find available configuration areas and inspect code-defined catalogs, recognizing that visible choices depend on access and enabled components.",
    details: `
      <h3>Purpose</h3><p>Use Config to find settings and Catalogs to inspect the choices and capabilities registered by the application.</p>
      <h3>Before you start</h3><p>Administrator access is required for these pages. Individual destinations retain their own gates. A catalog describes registered capabilities; it is not the same as an editable dropdown list.</p>
      <h3>How to use this page</h3><ol><li>Choose the configuration section for the behavior you intend to change.</li><li>Inspect a catalog's entries and descriptions before opening a related editor.</li><li>Use Dropdown Lists for editable options, not Catalogs for creating new code-defined plugin kinds.</li></ol>
      <h3>Limitations and common problems</h3><p>Loading or Couldn't load is not an empty catalog. Retry the read or ask an administrator to investigate. A missing navigation item may reflect access or a disabled component rather than missing records.</p>`,
  },
  {
    id: "system:dropdown-options",
    paths: ["/config/options", "/config/options/%/list", "/config/options/%/export", "/config/options/%/import"],
    summary: "Maintain a specific dropdown list and preview imports before applying creates, updates, or deletion of records missing from the file.",
    details: `
      <h3>Purpose</h3><p>Review the offered option lists and maintain choices for the selected type.</p>
      <h3>Before you start</h3><p>Administrator access and the list's required component are needed. Some lists use their own dedicated page; do not assume every catalog entry is editable through the generic editor.</p>
      <h3>How to use this page</h3><ol><li>Confirm the list type and existing identifiers before adding or editing a choice.</li><li>Before exporting, review whether the selected list contains sensitive local configuration.</li><li>For import, select intended Create new records and Update matched records options, then inspect Preview.</li><li>Before enabling <strong>Delete records missing from the file</strong>, verify the file is complete: applying can permanently remove omitted choices.</li><li>Apply only the reviewed plan and inspect results.</li></ol>
      <h3>Limitations and common problems</h3><p>A preview does not write changes. Shared choices can be referenced by many records; deleting or changing them can alter offered workflows or be refused by references. Do not import one list's file into another type.</p>
      <p>Import preview and apply each accept an uncompressed JSON request of up to 50 MiB, including the file text and JSON formatting, transferred within two minutes. If it is too large, reduce the import. If capacity is unavailable, wait one minute before retrying. Check the current list before repeating an apply whose result was interrupted.</p>`,
  },
  {
    id: "system:worker-relationship-election-options",
    paths: ["/config/options/worker-relation-type/list"],
    summary: "Control which relationship types workers can choose when adding dependents in election wizards, without restricting staff relationship management.",
    details: `
      <h3>Purpose</h3><p>Keep relationship types available for staff records while controlling worker election choices.</p>
      <h3>Before you start</h3><p>Administrator access and the Worker Relationships feature are required to configure this list.</p>
      <h3>How to use this page</h3><ol><li>Add or edit a Worker Relationship Type.</li><li>Set <strong>Available to workers in election wizards</strong>. Leave it checked to offer this type to workers, or uncheck it to make the choice staff-only.</li><li>Save the type.</li></ol>
      <h3>Results and status meanings</h3><p>Types without a saved setting remain available to workers. Turning this off prevents new worker dependent additions with this type in First-time Enrollment, Open Enrollment, and Life Event, including an already-selected choice submitted after the setting changes. Staff can still use every type in enrollment, subject to existing validation, and manually create or edit relationships.</p>
      <h3>Limitations and common problems</h3><p>This setting does not alter existing relationships, posted elections, eligibility rules, or covered dependents. Workers whose accurate relationship is unavailable should contact staff rather than select an inaccurate type.</p>`,
  },
  {
    id: "system:entity-files-configuration",
    paths: ["/config/entity-files"],
    summary: "Configure each attachment area with its own filesystem, directory, and extension rules before enabling uploads or changing record-tab availability.",
    details: `
      <h3>Purpose</h3><p>Maintain the file areas used by entity attachments and published template images.</p>
      <h3>Before you start</h3><p>Administrator access and an available configured filesystem are required. Each area's component and Configured switch determine availability. Letter Templates and Workers Public Files require public storage and a recipient-reachable HTTPS PUBLIC_URL. Ordinary Workers attachments remain separate; do not make their private filesystem public.</p>
      <h3>How to use this page</h3><ol><li>Find the intended entity area, such as Payments or Payment Batches.</li><li>Choose Filesystem and set Directory using the tokens offered for that area.</li><li>Set Allowed extensions and review the Configured switch before saving.</li><li>For published template images, follow the public-storage and reachable HTTPS requirements shown on the card.</li></ol>
      <h3>Results and status meanings</h3><p>Disabling an area can hide its tab and refuse its routes. Existing migrated attachments may remain readable even when new-upload prerequisites are missing. Studio offers upload only for an existing letter template or explicitly targeted worker. Notifier settings, employer/provider compose, and message defaults use image URLs instead. Uploading publishes the image immediately and permanently: canceling edits, removing an image from HTML, deleting its owner, and orphan cleanup do not revoke its URL. Never upload confidential documents to these public areas.</p>
      <h3>Limitations and common problems</h3><p>Changing configuration does not move or repair every existing stored object. Published images accept PNG/JPEG up to 1 MB and must remain reachable by recipients. Do not delete published assets because a draft no longer uses them.</p>`,
  },
  {
    id: "system:entity-notes-configuration",
    paths: ["/config/entity-notes"],
    summary: "Enable notes for the intended entity areas and check applicable note types before changes hide or expose note workflows.",
    details: `
      <h3>Purpose</h3><p>Control where the Entity Notes framework is available.</p>
      <h3>Before you start</h3><p>Administrator access is required. Notes also need types configured for the intended record context.</p>
      <h3>How to use this page</h3><ol><li>Review the entity area and its component availability.</li><li>Change only the intended area's configured state.</li><li>Save and check the relevant record's Notes tab.</li></ol>
      <h3>Limitations and common problems</h3><p>Disabling an area hides its tab and refuses its routes; it is not a deletion of all notes. A missing type can prevent authoring even when the area is enabled. Configure the applicable type rather than borrowing one meant for another entity.</p>`,
  },
  {
    id: "system:contact-field-configuration",
    paths: ["/config/addresses"],
    summary: "Choose how postal addresses are checked across the application, by local pattern rules or Google Places; a new selection applies as soon as you pick it.",
    details: `
      <h3>Purpose</h3><p>Set the one validation mode used wherever a postal address is entered or checked.</p>
      <h3>Before you start</h3><p>Administrator access is required. This is a shared setting, not an editor for one person's address.</p>
      <h3>How to use this page</h3><ol><li>Read <strong>Current Mode</strong> to see which mode is in use.</li><li>Open <strong>Validation Mode</strong>.</li><li>Select <strong>Local Validation</strong> or <strong>Google Places</strong>. There is no separate save step: the selection is saved when you make it.</li><li>Use a record's Addresses tab to correct an individual address.</li></ol>
      <h3>Results and status meanings</h3><p><strong>Configuration Updated</strong> confirms the new mode. <strong>Update Failed</strong> means nothing changed, and the selection returns to the mode that was in use.</p>
      <h3>Limitations and common problems</h3><p>Changing the mode does not re-check addresses that are already saved. Phone number validation is not set on this page.</p>`,
  },
  {
    id: "system:users-roles-policies",
    paths: ["/admin/users/list", "/admin/users/roles", "/admin/users/policies", "/admin/permissions", "/config/users/list", "/config/users/roles", "/config/users/policies", "/config/users/permissions"],
    summary: "Review users, roles, permissions, and access policies before changing shared access that may affect many accounts.",
    details: `
      <h3>Purpose</h3><p>Manage user accounts and role assignments and inspect the application's permission and access-policy definitions.</p>
      <h3>Before you start</h3><p>Administrator access is required. Roles group permissions; policies also evaluate record scope and other requirements. Viewing a definition is not authority to edit that definition.</p>
      <h3>How to use this page</h3><ol><li>Confirm the intended user or role.</li><li>Review existing assignments and affected accounts.</li><li>Before changing active state or permissions, preserve a known authorized administrator path so staff are not locked out.</li><li>Use Permissions for role-permission assignments and read the dedicated assignment help there.</li></ol>
      <h3>Limitations and common problems</h3><p>A permission does not override a disabled component or a record-specific policy. Changes can affect more than one user. Do not assume the application prevents every last-administrator lockout; check your approved recovery arrangements before removing access.</p>`,
  },
  {
    id: "system:session-flood-administration",
    paths: ["/admin/users/sessions", "/config/users/sessions", "/admin/users/flood-events", "/admin/users/flood-events/config"],
    summary: "Review sign-in sessions and rate-limit events before removing sessions or changing flood controls that protect application access.",
    details: `
      <h3>Purpose</h3><p>Inspect sessions and flood events, which record activity used by configured rate limits.</p>
      <h3>Before you start</h3><p>Administrator access is required. Distinguish a legitimate blocked user from repeated abusive or automated activity before changing protection.</p>
      <h3>How to use this page</h3><ol><li>Review the relevant user, event type, dates, and available filters.</li><li>Before deleting a session, understand that the associated browser can lose its sign-in session.</li><li>Review the scope of a flood-control change or reset before applying it.</li></ol>
      <h3>Limitations and common problems</h3><p>Removing evidence or relaxing a limit is not a password reset or permission grant. Sessions and external identity-provider sessions are separate. Keep sensitive session or log details out of broadly shared help and messages.</p>`,
  },
  {
    id: "system:masquerade",
    paths: ["/admin/users/masquerade"],
    summary: "Review the target account before starting masquerade, because actions run with that user's identity until you stop the session.",
    details: `
      <h3>Purpose</h3><p>Use authorized masquerade to inspect the application as another user.</p>
      <h3>Before you start</h3><p>The masquerade policy must grant access. Do not use this workflow to perform unapproved business actions or collect private credentials.</p>
      <h3>How to use this page</h3><ol><li>Search User by Email and verify the exact target.</li><li>Before <strong>Start Masquerade</strong>, understand that subsequent actions use the effective target user, including notifications and audit attribution with masquerade provenance.</li><li>Select <strong>Stop Masquerade</strong> in the header when finished.</li></ol>
      <h3>Limitations and common problems</h3><p>Stop the current masquerade before starting another. Merely viewing a dashboard for another user is not masquerade. Avoid mutations when investigating a display problem.</p>`,
  },
  {
    id: "system:auth-provisioning-settings",
    paths: ["/config/auth-settings"],
    summary: "Review configured sign-in provisioning and SAML role mappings before changing who can receive a new local account and provider-managed roles.",
    details: `
      <h3>Purpose</h3><p>Control provisioning for the configured sign-in providers and the offered SAML attribute-to-role mappings.</p>
      <h3>Before you start</h3><p>Administrator access is required. This page configures supported application behavior; it does not create an external identity-provider connection or recover a lost credential.</p>
      <h3>How to use this page</h3><ol><li>Review which providers are configured and which provisioning choices they offer.</li><li>Check Reject versus Create for new-account provisioning.</li><li>For SAML mappings, verify attribute, optional matching value, and intended role.</li><li>Before saving, review the access that future sign-ins can receive.</li></ol>
      <h3>Limitations and common problems</h3><p>Local accounts do not use automatic provider provisioning here. Provider-managed role reconciliation differs from manually assigned local roles. Do not add fictitious group mappings for a provider that does not offer them on this page.</p>`,
  },
  {
    id: "system:linked-user-settings",
    paths: ["/config/employers/user-settings", "/config/workers/user-settings"],
    summary: "Configure linked-user defaults or worker-list behavior for the selected audience without assuming those settings create every account or grant universal access.",
    details: `
      <h3>Purpose</h3><p>Maintain employer or worker user defaults, or the separate worker-list settings shown by the page.</p>
      <h3>Before you start</h3><p>Administrator access and each required login component are needed. Worker and employer roles serve different scopes.</p>
      <h3>How to use this page</h3><ol><li>Confirm the audience named by the page.</li><li>Review configured required and optional roles or list settings.</li><li>Before saving, check how linked users or filtered worker lists will be affected.</li></ol>
      <h3>Limitations and common problems</h3><p>A default role does not authorize all organization records. Changing list settings is not changing worker evidence. Existing account linkage and sign-in-provider identity require separate review.</p>`,
  },
  {
    id: "system:system-status-logs",
    paths: ["/config/system-status", "/admin/debug/event-bus"],
    summary: "Inspect system status, retained logs, or debug events without treating a missing entry as proof that background work never ran.",
    details: `
      <h3>Purpose</h3><p>Use read-only status and log views to identify the failing subsystem and available evidence.</p>
      <h3>Before you start</h3><p>Administrator access is required; Event Bus also requires Debug. Logs can contain sensitive operational information and must not be copied into global help.</p>
      <h3>How to use this page</h3><ol><li>Check the selected time range and filters.</li><li>Read the actual failure or blocker and identify its source workflow.</li><li>Before any clear, purge, or debug action, review whether evidence or business behavior will change.</li></ol>
      <h3>Limitations and common problems</h3><p>Not every console event is retained in the administrative log viewer. A missing log does not prove no work occurred. A ready server does not prove every scheduled job, vendor, or queue is healthy.</p>`,
  },
  {
    id: "system:system-log-retention",
    paths: ["/config/logs/retention"],
    summary: "Browse System Logs and choose how long each exact module and operation combination is retained, with Keep always as the default.",
    details: `
      <h3>Purpose</h3><p>Use <strong>Logs</strong> to browse, filter, search and open entry details. Use <strong>Retention</strong> to review counts and saved retention policies.</p>
      <h3>Before you start</h3><p>Administrator access is required. Shortening retention permits irreversible deletion of System Logs on a future live sweep. Review your evidence requirements before saving.</p>
      <h3>How to use this page</h3><ol><li>Open <strong>Retention</strong> and review module/type, operation/action and entry counts, including saved combinations with zero entries.</li><li>Choose <strong>Keep always</strong> or <strong>Keep for days</strong> and enter a positive whole number from 1 to 3650.</li><li>Select <strong>Save retention</strong> and check the save result. Use <strong>Refresh counts</strong> to update counts without losing unsaved edits.</li></ol>
      <h3>Results and status meanings</h3><p>New or unconfigured combinations use <strong>Keep always</strong>. <strong>Unspecified</strong> matches only missing values, not every value; empty strings are separate categories. Rules match the exact pair, with no wildcards. A day is an elapsed 24-hour period.</p><p>Saving a policy does not delete entries. The enabled <strong>Log entries</strong> data-retention plugin reads the saved policy at execution time. The shared <strong>Data Retention Sweep</strong> normally runs daily at 3 AM system time, unless rescheduled or disabled. Each run handles up to 500 entries; remaining expired entries wait for later sweeps. In <strong>test</strong> mode the sweep reports what the batch would delete and never deletes entries; live mode reports actual deletions.</p>
      <h3>Limitations and common problems</h3><p>If counts fail, retry with <strong>Refresh counts</strong>. Invalid saved settings refuse cleanup rather than choosing another policy; correct the variable in Options. Missing timestamps are never expired. This policy covers only System Logs, not console or external logs. Cron execution history and <strong>Delete Old Cron Logs</strong> remain separate and unchanged. Not every event is retained, so a missing entry does not prove that work never ran.</p>`,
  },
  {
    id: "system:environment-timezone",
    paths: ["/config/env", "/config/timezone", "/config/system-mode", "/config/worker-sirius-id-authority"],
    summary: "Review effective environment settings, site time, and system identity before changing shared behavior or settings that require reload or restart.",
    details: `
      <h3>Purpose</h3><p>Inspect effective application settings, database source information, site/system time, and worker identifier authority.</p>
      <h3>Before you start</h3><p>Administrator access is required. Confirm the environment before any change. Sensitive values belong only in approved secure configuration, not help, screenshots, or copied logs.</p>
      <h3>How to use this page</h3><ol><li>Review the effective value and its source, including any environment override.</li><li>Check whether the field takes effect immediately, by reload, or after restart.</li><li>For time, distinguish the site's system zone from a person's display zone.</li><li>Before changing system mode or identifier authority, review the displayed warning and affected workflows.</li></ol>
      <h3>Results and status meanings</h3><p>Personal display-zone changes do not move the site's calendar boundaries or scheduled processing. A saved value waiting on restart is not yet proof of a new running configuration. System mode is not proof that a database is development or production.</p>
      <h3>Limitations and common problems</h3><p>Do not allocate replacement worker IDs to bypass an external authority. Do not change the site zone to repair one person's display. Use the approved operations procedure for environment changes; this help is not a deployment runbook.</p>`,
  },
  {
    id: "system:denorm-maintenance",
    paths: ["/admin/denorm/%"],
    audiences: ["admin"],
    summary: "Inspect this denorm plugin's counts and errors before rebuilding, and distinguish queued recomputation from completed fresh results.",
    details: `
      <h3>Purpose</h3><p>Inspect one denorm plugin configuration's OK, Stale, Error, and Total counts and run maintenance actions when needed.</p>
      <h3>Before you start</h3><p>Administrator access and the relevant plugin/component are required. Investigate source data before rebuilding derived results. <strong>Counts last refreshed</strong> dates the displayed reading; use <strong>Refresh counts</strong> rather than <strong>Clear all records</strong> to refresh counts.</p>
      <h3>How to use this page</h3><ol><li>Review <strong>OK</strong>, <strong>Stale</strong>, and <strong>Error</strong> counts and inspect any failed records before rebuilding.</li><li>Read the scope and warning before running backfill or recompute actions.</li><li>After requesting work, monitor stale counts and subsequent consumer results.</li></ol>
      <h3>Results and status meanings</h3><p>A rebuild/backfill request enqueues stale rows and removes orphaned derived rows; computation and writes happen later through the stale-work processor. Disabled processing is paused, not proof no work is owed. For EDI, stale spans produce a non-blocking warning while background maintenance catches up, whereas missing initial backfill or Error records still block generation.</p>
      <h3>Limitations and common problems</h3><p>Queued does not mean freshly recomputed. Repeated rebuilds can add load without fixing invalid source configuration. Do not use a rebuild as proof that coverage, assignments, or balances were independently reconciled.</p>`,
  },
  {
    id: "system:record-metadata-maintenance",
    paths: ["/admin/metadata", "/admin/metadata/list", "/admin/metadata/backfill"],
    summary: "Inspect retained record provenance and backfill availability without inventing historical actors or dates that were never retained.",
    details: `
      <h3>Purpose</h3><p>Review Record History metadata and maintain supported record contexts.</p>
      <h3>Before you start</h3><p>Administrator access is required. Availability depends on actual database tables and registered record contexts, not every process or queue.</p>
      <h3>How to use this page</h3><ol><li>Choose the context and filters in the listing.</li><li>Inspect retained actor/date evidence and unknown values honestly.</li><li>Before backfill, review the selected context, missing-row count, and action scope.</li><li>Inspect results before requesting another batch.</li></ol>
      <h3>Limitations and common problems</h3><p>Backfill writes metadata; it does not reconstruct lost audit events or establish a historical person/date without evidence. It is not a replay of business workflows. Unavailable contexts need setup review, not arbitrary table names.</p>`,
  },
  {
    id: "system:restart-reload",
    paths: ["/admin/restart"],
    summary: "Review pending configuration changes and restart readiness before reloading supported settings or interrupting the application with a restart.",
    details: `
      <h3>Purpose</h3><p>Use Restart &amp; Reload to distinguish reloadable configuration from settings requiring a new process.</p>
      <h3>Before you start</h3><p>Administrator access is required. A restart interrupts requests and relies on a supervisor to bring the process back. Read the restart prediction and blockers before acting.</p>
      <h3>How to use this page</h3><ol><li>Review pending changes and their effect classification.</li><li>Use the reload control for supported settings and inspect per-setting successes or errors.</li><li>Before restart, review the impact and required confirmation.</li><li>Check that the application reports a new ready boot before reloading the page.</li></ol>
      <h3>Limitations and common problems</h3><p>A successful reload is not a process restart. A normal HTTP response alone does not prove a restart occurred. If confirmation times out or supervision is unknown, use the approved operator procedure rather than repeatedly requesting restart.</p>`,
  },
  {
    id: "system:background-work-monitoring",
    paths: ["/admin/ebs"],
    summary: "Review scheduled event evidence, distinguishing waiting, running, failed, and completed work before retry or cleanup actions.",
    details: `
      <h3>Purpose</h3><p>Inspect the saved state and results of deferred events.</p>
      <h3>Before you start</h3><p>Administrator access is required. An event scheduler is not a business decision history.</p>
      <h3>How to use this page</h3><ol><li>Check the queue type, period, record, and current filters.</li><li>Open the saved item and inspect results or failure information.</li><li>Before retry, run, cancel, or cleanup controls, review whether work can send notifications or change coverage records.</li></ol>
      <h3>Limitations and common problems</h3><p>Waiting work can depend on environment scheduling and component state. A stale browser view is not proof the worker stopped. Inspect committed effects before retrying; removal of queue evidence is not a reversal of business effects.</p>`,
  },
  {
    id: "system:administrative-file-browser",
    paths: ["/admin/file-browser", "/admin/file-browser/%"],
    summary: "Inspect stored-file metadata and authorized downloads while checking references and permanent deletion consequences before removing an object.",
    details: `
      <h3>Purpose</h3><p>Review files available through the administrative storage browser.</p>
      <h3>Before you start</h3><p>Administrator access and usable filesystem configuration are required. Stored files can contain personal evidence or assets referenced by sent communications.</p>
      <h3>How to use this page</h3><ol><li>Find the intended object and inspect its metadata.</li><li>Download only when authorized and keep the content securely.</li><li>Before any deletion, check entity and published-asset references and the displayed warning.</li></ol>
      <h3>Limitations and common problems</h3><p>A missing file can reflect inaccessible storage, not absence of a database record. Removing an object is not an approved replacement for entity attachment cleanup. Sent messages can outlive their templates and still need published images.</p>`,
  },
];
