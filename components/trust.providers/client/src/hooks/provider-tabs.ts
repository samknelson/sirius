import { useTabAccess } from "@/hooks/useTabAccess";

export function useProviderTabAccess(providerId: string | undefined, enabled = true) {
  return useTabAccess({ entityType: "provider", entityId: providerId, enabled });
}

export function useProviderContactTabAccess(contactId: string | undefined, enabled = true) {
  return useTabAccess({ entityType: "provider_contact", entityId: contactId, enabled });
}
