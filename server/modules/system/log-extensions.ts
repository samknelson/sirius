import { alterHooks } from "@shared/alter";

export interface LogHostResolution {
  hostEntityIds: string[];
  policy: string;
  entityId?: string;
}

/** A recognized optional owner may resolve its own log family, never authorize it. */
export const logHostResolutionHook = alterHooks.declare<LogHostResolution | null, { hostEntityId: string }>({
  id: "logs.resolve-host",
  description: "Resolve an optional entity's consolidated log hosts and access policy",
  semantics: "Answer only for an entity owned by the contributor. Preserve an existing resolution; the host enforces the returned policy. Errors refuse the request.",
});
