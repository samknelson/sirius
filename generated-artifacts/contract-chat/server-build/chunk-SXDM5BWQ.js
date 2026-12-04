import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/storage/utils/validation.ts
function throwIfInvalid(result) {
  if (!result.ok) {
    throw new DomainValidationError(result.errors);
  }
  return result.value;
}
function createStorageValidator(logic) {
  return {
    validate(data, existing) {
      const result = logic(data, existing);
      if (!result.ok) {
        return result;
      }
      const merged = { ...data, ...result.value };
      return { ok: true, value: merged };
    },
    validateOrThrow(data, existing) {
      const result = this.validate(data, existing);
      if (!result.ok) {
        throw new DomainValidationError(result.errors);
      }
      return result.value;
    }
  };
}
function createAsyncStorageValidator(logic) {
  return {
    async validate(data, existing) {
      const result = await logic(data, existing);
      if (!result.ok) {
        return result;
      }
      const merged = { ...data, ...result.value };
      return { ok: true, value: merged };
    },
    async validateOrThrow(data, existing) {
      const result = await this.validate(data, existing);
      if (!result.ok) {
        throw new DomainValidationError(result.errors);
      }
      return result.value;
    }
  };
}
function createNoopValidator() {
  return createStorageValidator(() => ({ ok: true, value: {} }));
}
var DomainValidationError;
var init_validation = __esm({
  "server/storage/utils/validation.ts"() {
    DomainValidationError = class extends Error {
      constructor(errors) {
        const messages = errors.map((e) => `${e.field}: ${e.message}`).join("; ");
        super(`Validation failed: ${messages}`);
        this.name = "DomainValidationError";
        this.errors = errors;
      }
    };
  }
});

export {
  DomainValidationError,
  throwIfInvalid,
  createStorageValidator,
  createAsyncStorageValidator,
  createNoopValidator,
  init_validation
};
