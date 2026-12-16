import { beforeAll, expect, it, vi } from "vitest";
import { alterHooks } from "@shared/alter";
import { registerCoverageSourceClassification } from "../../server/coverage-source-classification";
import "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-healthnet";
import {
  ediEvidenceFixture, ediReadFixture, requireEdiPlugin, segmentStartRow,
} from "../../../trust.providers.edi/tests/edi/fixtures/harness";
import { readCoverageEvidence } from "../../../trust.providers.edi/server/plugins/trust/provider-edi/coverage-evidence";

vi.mock("../../../../server/services/component/cache", async importOriginal => ({
  ...await importOriginal<typeof import("../../../../server/services/component/cache")>(),
  isComponentEnabledSync: () => true,
}));
beforeAll(() => {
  registerCoverageSourceClassification();
  alterHooks.close({ isKnown: () => true, isEnabled: () => true, isEnabledSync: () => true });
});

it("keeps HealthNet family counts consistent with the real evidence exclusion", async () => {
  const healthnet = requireEdiPlugin("sitespecific-bao-healthnet");
  const parent = {
    id: "parent-10", workerId: "parent", benefitId: "benefit", year: 2026, month: 10,
    employerId: "employer", employerSiriusId: "100", sourceRelationId: null,
  };
  const attached = { ...parent, id: "child-10", workerId: "child", sourceRelationId: "relation" };
  const own = { ...parent, id: "child-own-10", workerId: "child" };
  const fixture = ediEvidenceFixture([
    [{ id: "benefit", siriusId: "H" }],
    [{ population: 3, missing: 0, stale: 0, failed: 0, revision: "fixture" }],
    [], [], [{
      id: "span",
      data: {
        workerId: "parent", subscriberWorkerId: "parent", benefitId: "benefit", sourceRelationId: null,
        startMonth: "2026-03-01", continuityStartMonth: "2026-03-01", lastCoveredMonth: "2026-10-01",
        usable: true, isCobra: false,
        ending: {
          month: "2026-11-01", reason: "retained-coverage-inference", eventId: "event",
          eventData: { provenance: "coverage_inferred" },
        },
      },
    }],
    [parent], [attached], [attached, own],
    [segmentStartRow(parent, { restart: 3 })],
    [{ id: "relation", worker1: "parent", worker2: "child", startYmd: null, endYmd: null, relationType: "child" }],
    [{ id: "parent", name: "Fictional Parent" }, { id: "child", name: "Fictional Child" }],
    [{ id: "benefit", name: "Fictional Plan" }],
    [{ id: "employer", name: "Fictional Employer" }],
  ], true);
  const evidence = await readCoverageEvidence(fixture.ctx, healthnet);
  fixture.assertReadsConsumed();
  expect([...evidence.excludedIds].sort()).toEqual(["child-10", "child-own-10"]);

  const person = {
    contactId: "contact", workerSiriusId: "123", ssn: "001234567", givenName: "Fictional",
    familyName: "Example", middleName: null, email: "example@example.invalid",
    birthDate: "1980-01-01", genderCode: "F",
  };
  const dependent = {
    ...person, depWmbId: attached.id, depWorkerId: "child", employerId: "employer",
    sourceRelationId: "relation", relationId: "relation", subscriberWorkerId: "parent",
    relationSiriusId: "CH", benefitId: "benefit", year: 2026, month: 10,
  };
  const family = (retained: boolean) => {
    const assembly = ediReadFixture([
      [parent], [{ id: "benefit", siriusId: "H" }], [dependent],
      ...(retained ? [[segmentStartRow(attached, { restart: 3 })]] : []),
      [],
      [person], [], [], ...(retained ? [[], []] : []), [],
    ]);
    assembly.ctx.input = { asOfDate: "2026-10-01" };
    assembly.ctx.coverageEvidence = retained ? { ...evidence, excludedIds: new Set() } : evidence;
    return assembly;
  };
  for (const retained of [false, true]) {
    const assembly = family(retained);
    const rows = await healthnet.processBatch([parent.id], assembly.ctx);
    assembly.assertReadsConsumed();
    expect(rows.map(row => row.pk)).toEqual(retained ? [parent.id, `${parent.id}:relation`] : [parent.id]);
    expect(rows[0]).toMatchObject({
      numberCovered: retained ? "2" : "1", contractType: retained ? "2" : "1",
    });
  }
});
