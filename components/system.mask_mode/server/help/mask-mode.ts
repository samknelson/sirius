import type { SystemHelpEntry } from "../../../../server/help/system/index";

export const maskModeHelp: SystemHelpEntry = {
  id: "system:mask-mode",
  paths: ["/mask-mode"],
  summary: "Mask Mode hides parts of structured personal fields on screen while you use the normal application; it does not protect underlying data.",
  details: `
    <h3>Purpose</h3>
    <p>Use screen-only masking to reduce personal details visible during ordinary application use.
    It is not de-identification, a security boundary, HIPAA certification or approval to publish a recording.</p>
    <h3>Before you start</h3>
    <p>An administrator must enable the optional <strong>Mask Mode</strong> component and grant the <strong>system.mask_mode</strong> permission to roles that should use it.
    Only an authenticated user with the <strong>system.mask_mode</strong> permission sees the header control or can change the toggle for their login.</p>
    <h3>How to use this page</h3>
    <ol>
      <li>Enable <strong>Mask Mode</strong> in Components and assign the <strong>system.mask_mode</strong> permission if needed.</li>
      <li>Use the eye icon in the application header to change the setting. A muted gray eye means <strong>Mask Mode OFF</strong>; select it and confirm the screen-only limitations.</li>
      <li>A red eye with a slash means <strong>Mask Mode ON — screen only</strong>. Its tooltip and accessible name say the same status; also check the persistent screen-only indicator at the lower left before recording. Continue using normal pages, search, editing and authorized actions.</li>
      <li>Stop recording before turning the toggle OFF or disabling the component.</li>
    </ol>
    <h3>Results and status meanings</h3>
    <p>Names keep the first character of each space-separated part. SSNs and phone numbers keep their first digit,
    with separators retained. Email keeps its first local-part character and full domain.
    DOB keeps its normal date display and only its first digit; other date digits become asterisks.
    Structured personal addresses and identifiers keep the first character and separators.
    Empty values and no-data labels remain unchanged. Nonpersonal statuses, benefits, hours, balances, organization names and other dates are unchanged.</p>
    <p>Structured identities include worker entity names in ledger account Participants,
    Transactions and transaction details. Employer and provider organization names are not masked.
    Case narratives, notes and letters and transaction memos remain unchanged, even when they name a worker.</p>
    <p>Forms keep real values separately from the masked display. Focusing a personal input does not reveal the original;
    you can select or replace its value normally. Edit masked date controls using the keyboard;
    the native date popup is hidden while masking is ON so it does not reveal the selected birthday.
    Toggling does not save forms, change records, clear drafts or alter permissions.
    The preference survives navigation and refresh and updates other open tabs of the same login.
    Other users and separate logins are unaffected.</p>
    <p>Disabling the component ends screen masking for affected logins, not their sessions.
    Its confirmation warns you to stop recording. Re-enabling does not automatically turn masking back ON.
    Older restricted or revoked Mask Mode sessions recover in the normal application without a forced logout.
    The former /mask-mode control address returns to the application.</p>
    <h3>Limitations and common problems</h3>
    <p><strong>Notes, documents/files, photographs, message bodies, templates and their previews remain untouched, even if they contain personal information.</strong>
    No scanning, sanitization or extra reveal step is added. Ordinary downloads, exports, printing and clipboard operations are unchanged.</p>
    <p><strong>Real data remains in API responses, developer tools, browser memory, caches and storage.</strong>
    Copied underlying values, downloaded originals, public links and external sites are outside the claim.
    Do not show them in a recording that relies on screen masking.</p>
    <p>If an error indicator appears on the header Mask Mode icon, masking is not confirmed. Hover over or focus the icon
    to read the error details, do not record until the indicator clears on the next successful check (or retry the toggle),
    and confirm the ON/OFF status before recording. The application remains usable and does not redirect to the old training view.
    A sleeping tab may not update until it resumes. Review every screen and the complete recording before sharing.</p>
  `,
};
