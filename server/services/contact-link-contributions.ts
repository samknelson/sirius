import { alterHooks } from "@shared/alter";
import type { ContactLink } from "../modules/contact-links";

export interface ContactLinkCandidate {
  readonly contactId: string;
  /** Positive; the retained worker link always stays first at priority zero. */
  readonly priority: number;
  readonly link: ContactLink;
}
export const contactLinkCandidatesHook = alterHooks.declare<
  readonly ContactLinkCandidate[],
  { readonly contactIds: readonly string[] },
  Record<string, never>
>({
  id: "contact.link-candidates",
  description: "Add component-owned destinations for the selected contacts",
  semantics: "Batch only the offered contact IDs on the caller's connection. Add links without replacing host links or outranking a worker. Do not grant destination access.",
});
