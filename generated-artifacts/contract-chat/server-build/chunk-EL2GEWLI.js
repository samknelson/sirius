import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/generated/package-schemas.ts
var packageSchemaLoaders;
var init_package_schemas = __esm({
  "server/generated/package-schemas.ts"() {
    packageSchemaLoaders = {
      "./components/freeman/shared/schema/sitespecific/freeman/schema.ts": () => import("./schema-OTVR3BKQ.js"),
      "./components/freeman/shared/schema/sitespecific/freeman/edls-migrate-schema.ts": () => import("./edls-migrate-schema-KAJ7CTEQ.js")
    };
  }
});

export {
  packageSchemaLoaders,
  init_package_schemas
};
