import { z } from "zod";
import { registerVariableEntry } from "../../../server/modules/system/variable-registry";

export function registerProviderRoleVariables(): void {
  for (const name of ["trust_provider_user_roles_required", "trust_provider_user_roles_optional"]) {
    registerVariableEntry(name, {
      component: "trust.providers.login",
      schema: z.array(z.string()).transform(ids => Array.from(new Set(ids))),
    });
  }
}
