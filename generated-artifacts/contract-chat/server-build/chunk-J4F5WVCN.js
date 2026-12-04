import {
  createUnifiedOptionsStorage,
  init_unified_options,
  optionsMetadata,
  resolveFieldChoices
} from "./chunk-HN6H6RFX.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/modules/options-registry.ts
function getUnifiedStorage() {
  if (!unifiedStorage) {
    unifiedStorage = createUnifiedOptionsStorage();
  }
  return unifiedStorage;
}
function createTypeConfig(type) {
  const storage = getUnifiedStorage();
  const metadata = optionsMetadata[type];
  const enumConstraints = () => {
    const constraints = {};
    for (const field of resolveFieldChoices(metadata.fields)) {
      if (field.inputType === "enum" && field.enumOptions?.length) {
        constraints[field.name] = field.enumOptions.map((o) => o.value);
      }
    }
    return constraints;
  };
  return {
    name: metadata.displayName,
    type,
    getAll: () => storage.list(type),
    get: (id) => storage.get(type, id),
    create: (data) => storage.create(type, data),
    update: (id, data) => storage.update(type, id, data),
    delete: (id) => storage.delete(type, id),
    requiredFields: metadata.requiredFields,
    optionalFields: metadata.optionalFields,
    requiredComponent: metadata.requiredComponent,
    writeSchema: metadata.writeSchema,
    enumConstraints
  };
}
function getOptionsType(type) {
  return optionsTypeRegistry[type];
}
function getOptionsStorage() {
  return getUnifiedStorage();
}
var unifiedStorage, optionsTypeRegistry;
var init_options_registry = __esm({
  "server/modules/options-registry.ts"() {
    init_unified_options();
    unifiedStorage = null;
    optionsTypeRegistry = Object.fromEntries(
      Object.keys(optionsMetadata).map((type) => [
        type,
        createTypeConfig(type)
      ])
    );
  }
});

export {
  optionsTypeRegistry,
  getOptionsType,
  getOptionsStorage,
  init_options_registry
};
