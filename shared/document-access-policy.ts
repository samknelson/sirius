import { alterHooks } from "./alter";

export const documentAccessPolicyHook = alterHooks.declareSync<string | undefined, {
  documentType: string; verb: "view" | "edit"; surface: "file" | "signature";
}>({
  id: "documents.associated-policy",
  description: "Resolve an associated document's owner policy for signatures and files",
  semantics: "Return only the policy of a document owned by the contributor. Preserve all other owners and host authorization; absence never grants authority.",
});

export function associatedDocumentPolicy(
  documentType: string, verb: "view" | "edit", surface: "file" | "signature",
  hostPolicy?: string,
) {
  return alterHooks.runSync(documentAccessPolicyHook, hostPolicy, { documentType, verb, surface });
}
