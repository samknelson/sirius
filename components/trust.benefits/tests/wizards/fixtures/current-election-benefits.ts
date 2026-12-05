import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../../../../../server/services/component/cache", async original => ({
  ...await original<typeof import("../../../../../server/services/component/cache")>(),
  isComponentEnabledSync: () => true,
}));
import type { WizardPlugin, WizardStepContext } from "../../../../../server/plugins/wizards/types";

const { evaluateBenefitEligibility } = vi.hoisted(() => ({
  evaluateBenefitEligibility: vi.fn(),
}));
vi.mock("../../../server/plugins/trust/eligibility/executor", () => ({
  evaluateBenefitEligibility,
  pluginConfigToEligibilityRule: vi.fn(() => ({})),
}));

const benefits = ["medical", "dental"].map(kind => ({
  id: `benefit-${kind}`, name: kind === "medical" ? "Medical" : "Dental",
  benefitType: null, benefitTypeName: null, benefitTypeSequence: null,
  benefitTypeOnlyOne: false, benefitTypeShowOnEnrollmentWizards: true,
}));

function makeContext(currentElection: { benefitIds: string[] } | null) {
  const getActiveByWorker = vi.fn().mockResolvedValue(currentElection ?? undefined);
  return {
    getActiveByWorker,
    context: {
      wizard: { data: { workerId: "worker-1", policyId: "policy-1" } },
      storage: {
        workers: { getWorker: vi.fn().mockResolvedValue({ id: "worker-1" }) },
        policies: { getPolicyById: vi.fn().mockResolvedValue({ id: "policy-1", data: { benefitIds: benefits.map(benefit => benefit.id) } }) },
        pluginConfigs: { search: vi.fn().mockResolvedValue([]) },
        trustBenefits: { getAllTrustBenefits: vi.fn().mockResolvedValue(benefits) },
        workerTrustElections: { getActiveByWorker },
      },
    } as unknown as WizardStepContext,
  };
}

/** Shared assertions; each owner supplies its own plugin, never an owned import here. */
export function currentElectionBenefitsChecks(label: string, plugin: Pick<WizardPlugin, "steps">): void {
  describe(`${label} current-election benefit context`, () => {
    beforeEach(() => {
      evaluateBenefitEligibility.mockResolvedValue({ eligible: true, results: [] });
    });
    it("returns current benefit IDs without changing the eligible choices", async () => {
      const { context, getActiveByWorker } = makeContext({ benefitIds: ["benefit-medical"] });
      const step = plugin.steps?.find(step => step.id === "benefits");
      expect(step?.getData).toBeTypeOf("function");
      const result = await step!.getData!(context);
      expect(getActiveByWorker).toHaveBeenCalledWith("worker-1");
      expect(result).toEqual({
        records: [
          expect.objectContaining({ benefitId: "benefit-medical", eligible: true }),
          expect.objectContaining({ benefitId: "benefit-dental", eligible: true }),
        ],
        currentlyElectedBenefitIds: ["benefit-medical"], ineligibleCount: 0,
      });
    });
    it("returns no current election benefit IDs when none is recorded", async () => {
      const { context } = makeContext(null);
      const step = plugin.steps?.find(step => step.id === "benefits");
      const result = await step!.getData!(context);
      expect(result).toMatchObject({
        records: expect.arrayContaining([
          expect.objectContaining({ benefitId: "benefit-medical" }),
          expect.objectContaining({ benefitId: "benefit-dental" }),
        ]),
        currentlyElectedBenefitIds: [], ineligibleCount: 0,
      });
    });
  });
}
