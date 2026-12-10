import { alterHooks } from "@shared/alter";
import type { ComposeScopeName } from "@shared/comm-compose";
import type { TokenEntityType } from "../plugins/tokens";

export interface ComposeScope {
  name: ComposeScopeName;
  kind: TokenEntityType;
  rootName: string;
  contactIdOf(row: Record<string, unknown>): string | undefined;
}

export const composeScopeHook = alterHooks.declare<
  ComposeScope | null, { readonly name: ComposeScopeName }, Record<string, never>
>({
  id: "comm.compose-scope",
  description: "Resolve a component-owned one-off message surface",
  semantics: "Only unhandled scopes participate. Preserve the host's staff gate and derive the addressee from the authorized record; null refuses without loading a record.",
});
