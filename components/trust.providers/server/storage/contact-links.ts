import { asc, eq, inArray } from "drizzle-orm";
import { getClient } from "../../../../server/storage/transaction-context";
import type { ContactLinkCandidate } from "../../../../server/services/contact-link-contributions";
import { trustProviderContacts, trustProviders } from "../../shared/schema/trust/providers-schema";

export async function providerContactLinks(contactIds: readonly string[]): Promise<ContactLinkCandidate[]> {
  if (!contactIds.length) return [];
  const rows = await getClient().select({
    id: trustProviderContacts.id, contactId: trustProviderContacts.contactId,
    providerName: trustProviders.name,
  }).from(trustProviderContacts)
    .innerJoin(trustProviders, eq(trustProviders.id, trustProviderContacts.providerId))
    .where(inArray(trustProviderContacts.contactId, [...contactIds]))
    .orderBy(asc(trustProviders.name));
  return rows.map(row => ({
    contactId: row.contactId, priority: 10,
    link: {
      type: "trust_provider_contact",
      url: `/trust-provider-contacts/${row.id}`,
      label: `Provider: ${row.providerName}`,
      entityName: row.providerName,
    },
  }));
}
