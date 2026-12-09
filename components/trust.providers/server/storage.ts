import { storage } from "../../../server/storage";
import type { ContactsStorage } from "../../../server/storage/contacts";
import { withStorageLogging } from "../../../server/storage/middleware/logging";
import { withStorageReadCache } from "../../../server/storage/middleware/read-cache";
import {
  createTrustProviderStorage,
  trustProviderLoggingConfig,
  trustProviderReadCacheConfig,
  type TrustProviderStorage,
} from "./storage/trust/providers";
import {
  createTrustProviderContactStorage, trustProviderContactLoggingConfig,
  type TrustProviderContactStorage,
} from "./storage/trust/provider/contacts";

export function createStorage(): {
  trustProviders: TrustProviderStorage;
  trustProviderContacts: TrustProviderContactStorage;
} {
  // The bridge constructs component stores before the host's contacts store.
  // Resolve these existing logged writes only when a contact edit executes.
  const contactWrites: Pick<ContactsStorage, "updateEmail" | "updateNameComponents"> = {
    updateEmail: (...args) => storage.contacts.updateEmail(...args),
    updateNameComponents: (...args) => storage.contacts.updateNameComponents(...args),
  };
  return {
    trustProviders: withStorageLogging(
      withStorageReadCache(createTrustProviderStorage(), trustProviderReadCacheConfig),
      trustProviderLoggingConfig,
    ),
    trustProviderContacts: withStorageLogging(
      createTrustProviderContactStorage(contactWrites), trustProviderContactLoggingConfig,
    ),
  };
}
