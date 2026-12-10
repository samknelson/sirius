import { systemHelpEntriesHook, type SystemHelpEntry } from "../../../server/help/system";
import { alterHooks } from "../../../shared/alter";

const contracts: SystemHelpEntry = {
  id: "system:contracts-articles",
  paths: ["/contracts", "/contract/%", "/contract/%/edit", "/contract/%/article/%/edit", "/contract/%/articles", "/contract/%/articles/outline", "/contract/%/articles/edit", "/contract/%/outline", "/contract/%/full-text", "/contract/%/logs"],
  summary: "Review contract text and article structure, and check shared content and deletion effects before changing articles or sections.",
  details: `
    <h3>Purpose</h3><p>Use outline views for structure and Full Text for the assembled contract content.</p>
    <h3>Before you start</h3><p>Contracts and the relevant staff/entity access are required. Editing article structure differs from editing an article's sections.</p>
    <h3>How to use this page</h3><ol><li>Confirm the contract and review its current outline.</li><li>Use article editing to set Number, Name, and ordering where offered.</li><li>Open the article's sections to maintain its text.</li><li>Before deleting an article or section, review the confirmation and contained content.</li><li>Inspect the outline and Full Text after saving.</li></ol>
    <h3>Limitations and common problems</h3><p>Changing structure can alter the assembled text and references. Saving text here is not proof of legal adoption, publication outside this application, or notification to workers. Keep local approval procedures separate.</p>`,
};

alterHooks.registerSync(systemHelpEntriesHook, {
  id: "contract.help", component: "contract", priority: 100, metadata: {},
  description: "Offer Contract guidance and the shared rich-editor path",
  alter: entries => [...entries.map(entry => entry.id === "system:rich-editor-formatting"
    ? { ...entry, paths: [...entry.paths, "/contract/%/article/%/edit"] } : entry), contracts],
});
