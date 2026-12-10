import type { SystemHelpEntry } from "../../../../server/help/system";
const contactRoot = "/trust-provider-contacts/%";
const paths: Readonly<Record<string, string[]>> = {
  "system:entity-notes": ["/trust/provider/%/notes"],
  "system:entity-files": ["/trust/provider/%/files"],
  "system:entity-record-history": ["/trust/provider/%/logs"],
  "system:organization-contact-links": [contactRoot, `${contactRoot}/edit`, `${contactRoot}/name`, `${contactRoot}/providers`],
  "system:contact-information": ["email", "phone-numbers", "addresses"].map(tab => `${contactRoot}/${tab}`),
  "system:worker-linked-user": [`${contactRoot}/user`],
  "system:direct-communications": ["email", "sms", "postal", "inapp"].map(medium => `${contactRoot}/comm/send-${medium}`),
  "system:communication-history": [`${contactRoot}/comm/history`],
  "system:compose-message-defaults": [`${contactRoot}/comm/send-email`, `${contactRoot}/comm/send-postal`],
  "system:postal-address-lines": [`${contactRoot}/addresses`],
};
export function providerContactHelpPaths(entry: SystemHelpEntry): SystemHelpEntry {
  if (!paths[entry.id]) return entry;
  let details = entry.details;
  if (entry.id === "system:organization-contact-links" && details) {
    const fragments = {
      "<!-- organization-contact-purpose -->": " or providers",
      "<!-- organization-contact-prerequisites -->": " Provider contact access uses its own management policy and requires enabled provider features.",
      "<!-- organization-contact-action -->": " or <strong>Add to Provider</strong>",
      "<!-- organization-contact-result -->": " or Provider Association",
    };
    for (const [marker, text] of Object.entries(fragments)) details = details.replace(marker, text + marker);
  }
  return { ...entry, paths: [...entry.paths, ...paths[entry.id]], details };
}
