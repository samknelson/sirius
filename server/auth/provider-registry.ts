/**
 * The auth provider registry, kept free of the auth module's import-time side
 * effects so standalone scripts (which close alter registration before any
 * auth code loads) can ask for the default provider. Import only types and the
 * logger here.
 */
import type { AuthProvider, ProviderRegistry } from "./types";
import type { AuthProviderType } from "@shared/schema";
import { logger } from "../logger";

class AuthProviderRegistry implements ProviderRegistry {
  private providers = new Map<AuthProviderType, AuthProvider>();
  private defaultProviderType: AuthProviderType | null = null;

  register(provider: AuthProvider): void {
    this.providers.set(provider.type, provider);
    logger.info(`Auth provider registered: ${provider.type}`);
  }

  get(type: AuthProviderType): AuthProvider | undefined {
    return this.providers.get(type);
  }

  getDefault(): AuthProvider | undefined {
    if (this.defaultProviderType) {
      return this.providers.get(this.defaultProviderType);
    }
    const firstProvider = this.providers.values().next().value;
    return firstProvider;
  }

  getAll(): AuthProvider[] {
    return Array.from(this.providers.values());
  }

  setDefault(type: AuthProviderType): void {
    if (!this.providers.has(type)) {
      throw new Error(`Cannot set default provider: ${type} is not registered`);
    }
    this.defaultProviderType = type;
    logger.info(`Default auth provider set to: ${type}`);
  }
}

export const providerRegistry = new AuthProviderRegistry();
