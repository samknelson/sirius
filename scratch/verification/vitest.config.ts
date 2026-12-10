import base from "../../vitest.config";
export default {
  ...base,
  test: { ...base.test, include: ["scratch/verification/alternate-tax-lifecycle.test.ts"] },
};
