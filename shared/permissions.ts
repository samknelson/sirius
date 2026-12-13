export interface PermissionDefinition {
  key: string;
  description: string;
  module?: string; // Which module registered this permission
}

export type PermissionRegistrationHook = (registry: PermissionRegistry) => void;

export class PermissionRegistry {
  private permissions = new Map<string, PermissionDefinition>();
  private hooks: PermissionRegistrationHook[] = [];
  private isInitialized = false;

  /**
   * Register a single permission
   */
  register(permission: PermissionDefinition): void {
    if (this.permissions.has(permission.key)) {
      throw new Error(`Permission '${permission.key}' is already registered`);
    }
    this.permissions.set(permission.key, permission);
  }

  /**
   * Register multiple permissions at once
   */
  registerMany(permissions: PermissionDefinition[]): void {
    permissions.forEach(permission => this.register(permission));
  }

  /**
   * Get all registered permissions
   */
  getAll(): PermissionDefinition[] {
    return Array.from(this.permissions.values());
  }

  /**
   * Check if a permission exists
   */
  exists(key: string): boolean {
    return this.permissions.has(key);
  }

  /**
   * Get a permission by key
   */
  getByKey(key: string): PermissionDefinition | undefined {
    return this.permissions.get(key);
  }

  /**
   * Get all permission keys
   */
  getKeys(): string[] {
    return Array.from(this.permissions.keys());
  }

  /**
   * Get permissions by module
   */
  getByModule(module: string): PermissionDefinition[] {
    return this.getAll().filter(p => p.module === module);
  }

  /**
   * Register a hook function that will be called during initialization
   */
  addHook(hook: PermissionRegistrationHook): void {
    if (this.isInitialized) {
      // If already initialized, execute the hook immediately
      hook(this);
    } else {
      // Otherwise, queue it for later execution
      this.hooks.push(hook);
    }
  }

  /**
   * Execute all registered hooks (private - use markInitialized instead)
   */
  private executeHooks(): void {
    this.hooks.forEach(hook => hook(this));
    // Clear hooks after execution to prevent duplicate execution
    this.hooks = [];
  }

  /**
   * Check if registry is initialized
   */
  isRegistryInitialized(): boolean {
    return this.isInitialized;
  }

  /**
   * Mark registry as initialized and execute any remaining hooks
   */
  markInitialized(): void {
    if (!this.isInitialized) {
      try {
        // Execute hooks until no new ones are added
        while (this.hooks.length > 0) {
          const currentHooks = this.hooks.slice();
          this.hooks = [];
          currentHooks.forEach(hook => {
            try {
              hook(this);
            } catch (error) {
              // Log hook errors but continue with other hooks
              console.error(`Permission registry hook failed:`, error);
            }
          });
        }
        // Only mark initialized after all hooks complete successfully
        this.isInitialized = true;
      } catch (error) {
        // If initialization fails, reset state
        this.hooks = [];
        throw error;
      }
    }
  }

  /**
   * Clear all permissions (useful for testing)
   */
  clear(): void {
    this.permissions.clear();
    this.hooks = [];
    this.isInitialized = false;
  }
}

// Global registry instance
export const permissionRegistry = new PermissionRegistry();

/**
 * Initialize the registry with core permissions
 */
export function initializePermissions(): void {
  // Skip if already initialized to make this idempotent
  if (permissionRegistry.isRegistryInitialized()) {
    return;
  }

  // Register core permissions
  const corePermissions: PermissionDefinition[] = [
    {
      key: 'masquerade',
      description: 'Ability to masquerade as other users',
      module: 'core'
    },
    {
      key: 'staff',
      description: 'Staff level access',
      module: 'core'
    },
    {
      key: 'admin',
      description: 'Administrator level access',
      module: 'core'
    },
    {
      key: 'metadata.view',
      description: 'View record history metadata and provenance',
      module: 'core'
    },
    {
      key: 'users.view',
      description: 'View user accounts and profiles',
      module: 'core'
    },
    {
      key: 'workers.view',
      description: 'View workers and their profiles without granting edit access',
      module: 'core'
    },
    {
      key: 'policies.edit',
      description: 'Edit access policies',
      module: 'core'
    },
    {
      key: 'workers.comm',
      description: 'Access worker communication features (SMS, email, postal, in-app)',
      module: 'core'
    },
    {
      key: 'workers.ssn',
      description: 'Search for a worker by Social Security Number (the number itself is never displayed)',
      module: 'core'
    },
    {
      key: 'workers.ssn.view',
      description: 'View a worker\'s full unmasked Social Security Number on their profile and IDs tab. Granted to no role by default.',
      module: 'core'
    },
    {
      key: 'worker.delete',
      description: 'Permanently delete workers',
      module: 'core'
    },
    {
      key: 'worker.merge',
      description: 'Merge a duplicate worker record into the record being kept (moves its history, never changes the ledger). Granted to no role by default.',
      module: 'core'
    },
    {
      key: 'worker',
      description: 'Worker role - can view and manage their own worker profile',
      module: 'core'
    },
    {
      key: 'employer',
      description: 'Employer role - can view and manage employer-related information',
      module: 'core'
    },
  ];

  permissionRegistry.registerMany(corePermissions);

  // Mark as initialized and execute any registered hooks
  permissionRegistry.markInitialized();
}

/**
 * Helper function for modules to register their permissions
 */
export function registerModulePermissions(hook: PermissionRegistrationHook): void {
  if (permissionRegistry.isRegistryInitialized()) {
    // If already initialized, execute immediately
    hook(permissionRegistry);
  } else {
    // Otherwise, queue for initialization
    permissionRegistry.addHook(hook);
  }
}

// Export the registry as default
export { permissionRegistry as default };