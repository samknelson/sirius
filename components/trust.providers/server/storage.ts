import { getStorage } from "../../../server/storage/registry";
import { trustProviderStorage, type TrustProviderStorage } from "./storage/trust/providers";
import { trustProviderContactStorage, type TrustProviderContactStorage } from "./storage/trust/provider/contacts";

export function createStorage(): {
  trustProviders: TrustProviderStorage;
  trustProviderContacts: TrustProviderContactStorage;
} {
  return {
    get trustProviders() { return getStorage(trustProviderStorage); },
    get trustProviderContacts() { return getStorage(trustProviderContactStorage); },
  };
}
