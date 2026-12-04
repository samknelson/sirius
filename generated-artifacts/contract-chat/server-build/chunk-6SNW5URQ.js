import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// shared/utils/ssn.ts
function parseSSN(input) {
  if (!input) {
    throw new Error("SSN is required");
  }
  const digitsOnly = input.replace(/\D/g, "");
  if (digitsOnly.length === 0) {
    throw new Error("SSN must contain digits");
  }
  if (digitsOnly.length > 9) {
    throw new Error("SSN must be at most 9 digits");
  }
  const padded = digitsOnly.padStart(9, "0");
  return padded;
}
function formatSSN(ssn, format = "plain") {
  if (!ssn || ssn.length !== 9) {
    throw new Error("SSN must be exactly 9 digits for formatting");
  }
  if (!/^\d{9}$/.test(ssn)) {
    throw new Error("SSN must contain only digits");
  }
  if (format === "dashed") {
    return `${ssn.slice(0, 3)}-${ssn.slice(3, 5)}-${ssn.slice(5, 9)}`;
  }
  return ssn;
}
function validateSSN(input) {
  try {
    const parsed = parseSSN(input);
    const areaNumber = parsed.slice(0, 3);
    const groupNumber = parsed.slice(3, 5);
    const serialNumber = parsed.slice(5, 9);
    if (areaNumber === "000") {
      return {
        valid: false,
        error: "SSN area number cannot be 000"
      };
    }
    if (areaNumber === "666") {
      return {
        valid: false,
        error: "SSN area number cannot be 666 (reserved)"
      };
    }
    if (areaNumber.startsWith("9")) {
      return {
        valid: false,
        error: "SSN area number cannot start with 9"
      };
    }
    if (groupNumber === "00") {
      return {
        valid: false,
        error: "SSN group number cannot be 00"
      };
    }
    if (serialNumber === "0000") {
      return {
        valid: false,
        error: "SSN serial number cannot be 0000"
      };
    }
    return {
      valid: true,
      parsed
    };
  } catch (error) {
    return {
      valid: false,
      error: error instanceof Error ? error.message : "Invalid SSN format"
    };
  }
}
var init_ssn = __esm({
  "shared/utils/ssn.ts"() {
  }
});

export {
  parseSSN,
  formatSSN,
  validateSSN,
  init_ssn
};
