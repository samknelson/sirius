import { storage } from "../storage";
import { alterHooks } from "@shared/alter";
import { contactLinkCandidatesHook } from "../services/contact-link-contributions";

export interface ContactLink {
  type: string;
  url: string;
  label: string;
  entityName: string;
}

export interface ContactLinksResult {
  contactId: string;
  links: ContactLink[];
  mainLink: ContactLink | null;
}

export async function resolveContactLinks(contactId: string): Promise<ContactLinksResult> {
  const map = await resolveContactLinksForMany([contactId]);
  return map.get(contactId) ?? { contactId, links: [], mainLink: null };
}

function pickMainLink(links: ContactLink[], priorities: ReadonlyMap<ContactLink, number>): ContactLink | null {
  let selected: ContactLink | null = null;
  let selectedPriority = Infinity;
  for (const link of links) {
    const priority = priorities.get(link)
      ?? (link.type === "worker" ? 0 : link.type === "employer_contact" ? 20 : 100);
    if (priority < selectedPriority) {
      selected = link;
      selectedPriority = priority;
    }
  }
  return selected;
}

export async function resolveContactLinksForMany(contactIds: string[]): Promise<Map<string, ContactLinksResult>> {
  if (contactIds.length === 0) return new Map();

  const resultMap = new Map<string, ContactLinksResult>();
  for (const cid of contactIds) {
    resultMap.set(cid, { contactId: cid, links: [], mainLink: null });
  }

  const [contactNames, workerRows, ecRows, candidates] = await Promise.all([
    storage.contactLinks.getContactNames(contactIds),
    storage.contactLinks.getWorkersByContactIds(contactIds),
    storage.contactLinks.getEmployerContactsByContactIds(contactIds),
    alterHooks.run(contactLinkCandidatesHook, [], { contactIds }),
  ]);

  const nameMap = new Map(contactNames.map(c => [c.id, c.displayName]));

  for (const w of workerRows) {
    const entry = resultMap.get(w.contactId)!;
    entry.links.push({
      type: "worker",
      url: `/workers/${w.id}`,
      label: `Worker: ${nameMap.get(w.contactId) || "Unknown"}`,
      entityName: nameMap.get(w.contactId) || "",
    });
  }

  for (const ec of ecRows) {
    const entry = resultMap.get(ec.contactId)!;
    entry.links.push({
      type: "employer_contact",
      url: `/employer-contacts/${ec.id}`,
      label: `Employer: ${ec.employerName}`,
      entityName: ec.employerName,
    });
  }

  const priorities = new Map<ContactLink, number>();
  for (const candidate of candidates) {
    const entry = resultMap.get(candidate.contactId);
    if (!entry || !Number.isFinite(candidate.priority) || candidate.priority <= 0) {
      throw new Error("Invalid contributed contact destination");
    }
    entry.links.push(candidate.link);
    priorities.set(candidate.link, candidate.priority);
  }

  for (const entry of resultMap.values()) {
    entry.mainLink = pickMainLink(entry.links, priorities);
  }

  return resultMap;
}
