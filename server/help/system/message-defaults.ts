import type { SystemHelpEntry } from "./index";
import { editorFormattingDetails } from "./editor-formatting";

export const composeMessageDefaultsDetails = `
  <h3>Site-wide message branding</h3>
  <p>Write only your message body; site-wide branding is added automatically at delivery and stays separate from saved templates. Delivery previews include the current site-wide defaults. Do not copy the letterhead or footer into editable bodies or saved templates, or it will appear twice.</p>
  <p>Email uses <strong>Email Letterhead</strong>, then the message body, then <strong>Email Footer</strong>, including readable content in its plain-text alternative. App-composed postal letters use the independent <strong>Postal Letterhead</strong> once at the beginning of the first page, with <strong>Postal Footer</strong> and optional “Page X of Y” numbering repeated on every page. There is no separate postal header.</p>
  <p>The settings in effect when delivery runs apply to individual, bulk, automated, queued, and offline-record paths. Lob-hosted templates and already-rendered remote documents remain unchanged. Ask an admin to change site-wide defaults in Email Settings or Postal Settings. If a postal layout is refused, reduce oversized text, images, or table rows and preview again.</p>
`;

export const emailMessageDefaultsHelp: SystemHelpEntry = {
  id: "system:email-message-defaults",
  paths: ["/config/email"],
  audiences: ["admin"],
  summary: "Manage email delivery connections and the shared Email Letterhead and Email Footer added to outgoing messages.",
  details: `
    <h3>Purpose</h3>
    <p><strong>Email Letterhead</strong> adds fixed formatted content before every app-sent email body; <strong>Email Footer</strong> adds content once after it. This includes individual, bulk, automated, plain-text-only system messages, and offline records. Delivery connections, credentials, operation assignments, and provider tests are managed in <strong>Webclient vendor connections</strong>.</p>
    <h3>Before you start</h3>
    <p>You need admin access to change Email Settings. Keep credentials in approved secure settings, not help, letterheads, or template content. Email and Postal Letterheads are independent and remain saved when you change providers. Do not put recipient-specific tokens in site-wide defaults.</p>
    <h3>How to use this page</h3>
    <ol><li>Select <strong>Webclient vendor connections</strong> to review or change an email delivery connection.</li>
    <li>Edit <strong>Email Letterhead</strong> and <strong>Email Footer</strong> independently using the formatted-content editors.</li>
    <li>Select <strong>Preview unsaved changes</strong> to see an example without saving or sending a message.</li>
    <li>Select <strong>Save defaults</strong> to apply the change site-wide.</li>
    <li>To remove either block, select <strong>Clear Email Letterhead</strong> or <strong>Clear Email Footer</strong>, then <strong>Save defaults</strong>.</li></ol>
    <h3>Results and status meanings</h3>
    <p>Successful saves affect subsequent sends, including queued work when it is delivered. HTML and plain-text alternatives include the same combined content, in letterhead, body, footer order. Do not copy shared branding into templates or editable message bodies, or it will appear twice. Communication history retains the content and settings used at sending; later edits do not rewrite it.</p>
    <h3>Limitations and common problems</h3>
    <p>Neither block replaces a required subject or body or changes sending permissions, opt-in, allowlists, or provider requirements. Message defaults do not offer image uploads; enter an externally hosted HTTPS image URL if needed. Clear both blocks for unbranded delivery. Preview and save errors do not change saved settings; correct the content and try again.</p>
    <p>For a reversed-out footer, use Background and select its outer Container target, then choose Black. Set the text and each link to white separately; backgrounds do not recolor text for contrast. Confirm email and website destinations before adding links; do not guess them. Email clients may adjust colors, especially in dark mode, so the browser preview cannot promise identical inbox rendering.</p>
    ${editorFormattingDetails}
  `,
};

export const postalMessageDefaultsHelp: SystemHelpEntry = {
  id: "system:postal-message-defaults",
  paths: ["/config/postal"],
  audiences: ["admin"],
  summary: "Manage the postal return address, delivery connection link, Postal Letterhead, repeating Postal Footer, and optional page counts.",
  details: `
    <h3>Purpose</h3>
    <p><strong>Postal Letterhead</strong> appears once, at the beginning of the letter on its first page, below the reserved mailing-address area. <strong>Postal Footer</strong> repeats on every page, including continuation pages. <strong>Show page count</strong> adds accurate “Page X of Y” numbering below it. There is no separate postal header. Postal Settings also holds the <strong>Default return address</strong> for the selected postal delivery connection; connections and credentials are managed in <strong>Webclient vendor connections</strong>.</p>
    <h3>Before you start</h3>
    <p>You need admin access to change Postal Settings. Keep credentials in approved secure settings, never in help or letterheads. Postal and Email Letterheads are independent and survive provider changes. These defaults are fixed formatted content; recipient-specific tokens are not supported.</p>
    <h3>How to use this page</h3>
    <ol><li>Select <strong>Webclient vendor connections</strong> to review or change the postal delivery connection.</li>
    <li>Review <strong>Default return address</strong>, complete required address fields, and select <strong>Save return address</strong>.</li>
    <li>Edit <strong>Postal Letterhead</strong> and <strong>Postal Footer</strong> independently, and enable or disable <strong>Show page count</strong>.</li>
    <li>Select <strong>Preview unsaved changes</strong> to inspect an example first page and continuation page without saving or sending.</li>
    <li>Select <strong>Save defaults</strong> to apply the change. To remove content, use its <strong>Clear</strong> control and save. Clear both blocks and disable page counts to restore unbranded layout.</li></ol>
    <h3>Results and status meanings</h3>
    <p><strong>Return address saved</strong> confirms a return-address change; <strong>Unable to save return address</strong> means the save failed. Branding changes apply to subsequent individual, bulk, automated, and offline app-composed letters, including queued work when it is delivered. Delivery previews use the same PDF layout as sending. Preview guides are not printed. Saved templates and editable bodies do not acquire branding; history retains the effective content and layout settings actually used.</p>
    <h3>Limitations and common problems</h3>
    <p>If the return address cannot be loaded, an error message replaces the form and nothing can be saved there. Lob-hosted templates and already-rendered remote documents are sent unchanged: the app cannot add letterheads, footers, or page counts to them. Message defaults do not offer image uploads; enter an externally hosted HTTPS image URL if needed. Sending permissions, opt-in, allowlists, and provider rules still apply.</p>
    <p>Letterhead content must fit within 6.5 inches wide and 2 inches high; footer content must fit within 6.5 inches wide and 0.75 inches high. The renderer reserves body space, mailing-address/barcode space, and printer clearances. Oversized content, page breaks in branding, or clipped layout content is refused rather than overlapped. Reduce text, font size, spacing, or images and preview again.</p>
    ${editorFormattingDetails}
  `,
};

/**
 * Retained export for reference; consolidated into `direct-communications`,
 * `bulk-message-preparation`, and `letter-template-studio`.
 */
export const composeMessageDefaultsHelp: SystemHelpEntry = {
  id: "system:compose-message-defaults",
  paths: [
    "/workers/%/comm/send-email", "/users/%/comm/send-email",
    "/employer-contacts/%/comm/send-email",
    "/workers/%/comm/send-postal", "/users/%/comm/send-postal",
    "/employer-contacts/%/comm/send-postal",
    "/admin/letter-templates/%",
  ],
  summary: "Write only your message body; site-wide branding is added automatically at delivery and stays separate from saved templates.",
  details: `${composeMessageDefaultsDetails}${editorFormattingDetails}`,
};
