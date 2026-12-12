import type { SystemHelpEntry } from "./index";

export const studioPublicImagesDetails = `
  <h3>Public images in Template Studio</h3>
  <p>Uploads publish images immediately and permanently. Never upload confidential information. An administrator must configure the matching public area in Config → Entity Files and a recipient-reachable HTTPS PUBLIC_URL.</p>
  <p>In Template Studio for a saved letter template, existing bulk draft, or worker compose, enter an HTTPS Image URL or use <strong>Upload image</strong> if offered (PNG/JPEG up to 1 MB with bounded dimensions). Saving content is separate from publishing the uploaded image.</p>
  <p>Uploaded images belong to the saved template, bulk draft, or worker's separate public-files area. Canceling, removing an HTML image, or deleting its owner does not delete published bytes or revoke URLs already sent to recipients. Notifier settings, employer/provider compose, and message defaults do not offer uploads; enter an externally hosted HTTPS image URL instead.</p>
`;

/**
 * Retained export for reference; its guidance is consolidated into the canonical
 * page owners (`direct-communications`, `bulk-message-preparation`,
 * `letter-template-studio`, `email-message-defaults`, `postal-message-defaults`)
 * so pages render one coherent guide rather than stacked banners.
 */
export const studioPublicImagesHelp: SystemHelpEntry = {
  id: "system:studio-public-images",
  paths: ["/admin/letter-templates/%", "/workers/%/comm/send-email", "/workers/%/comm/send-postal", "/config/email", "/config/postal"],
  summary: "Use public image URLs in message content, or upload PNG/JPEG images when Studio has an existing supported owner.",
  details: studioPublicImagesDetails,
};
