import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { workerCommsDefinitionSchema, type WorkerCommsDefinition, type WorkerCommsOptions } from "@shared/worker-comms-compliance";
import Fields from "../../client/src/components/workers/compliance-population-fields";
import Period from "../../client/src/components/workers/compliance-period";
const definition: WorkerCommsDefinition = {
  ...workerCommsDefinitionSchema.parse({ name: "SPD", commTagId: "spd", statuses: ["delivered", "offline"], population: {} }),
  id: "def",
};
const options: WorkerCommsOptions = {
  tags: [], memberStatuses: [], benefits: [], employers: [], employerTypes: [], bargainingUnits: [], representatives: [],
  benefitsEnabled: false, bargainingUnitsEnabled: false, politicalEnabled: false, canManage: false, canBulk: false,
};
function renderFields(population: WorkerCommsDefinition["population"]) {
  return renderToStaticMarkup(<Fields population={population} options={options} drafts={{}} onChange={vi.fn()} onDraftChange={vi.fn()} />);
}
describe("benefit communication-report presentation", () => {
  it("keeps unavailable saved selections visible and explicitly clearable", () => {
    const html = renderFields({ ...definition.population, benefitIds: ["unavailable-benefit"] });
    expect(html).toContain("unavailable-benefit");
    expect(html).toContain("Remove unavailable choice unavailable-benefit");
  });
  it("renders the four history modes and only the active mode fields", () => {
    const population = { ...definition.population, benefitIds: ["medical"] };
    const current = renderFields(population);
    for (const label of ["Benefit history period", "Current benefit month", "Ever through reference month", "Last N months", "Date range"]) expect(current).toContain(label);
    expect(current).not.toContain('id="benefit-lookback-months"');
    expect(current).not.toContain('id="benefit-from"');
    const lookback = renderFields({ ...population, benefitPeriod: { mode: "lookback", months: 6 } });
    expect(lookback).toContain('id="benefit-lookback-months"');
    expect(lookback).toContain("The last N months includes the current month plus the N−1 preceding months.");
    expect(lookback).not.toContain('id="benefit-from"');
    const range = renderFields({ ...population, benefitPeriod: { mode: "range", from: "2025-01-15", through: "2025-03-02" } });
    expect(range).toContain('id="benefit-from"');
    expect(range).toContain('value="2025-01-15"');
    expect(range).toContain('id="benefit-through"');
    expect(range).toContain("Any selected benefit in any included month is enough to match.");
    expect(range).toContain("communication sent dates above are a separate filter");
  });
  it("defaults legacy definitions to current period and hides inactive period fields", () => {
    const current = renderFields({ ...definition.population, benefitIds: ["medical"] });
    expect(current).toContain('id="benefit-period-mode"');
    expect(current).toContain("Current benefit month");
    const empty = renderFields(definition.population);
    expect(empty).toContain("With no benefits selected, benefits do not restrict the population.");
    expect(empty).not.toContain('id="benefit-period-mode"');
    expect(renderToStaticMarkup(<Period definition={definition} record={{ benefitMonth: "2026-10" }} />)).toContain("Reference month: October 2026");
    expect(renderToStaticMarkup(<Period variant="qualification" />)).toContain("month granularity");
  });
  it("uses each definition's resolved history instead of the global month", () => {
    const value = { ...definition, population: { ...definition.population, benefitIds: ["medical"] } };
    const record = { benefitPeriod: { mode: "lookback" as const, fromMonth: "2026-08", throughMonth: "2026-10", referenceMonth: "2026-10", label: "Last 3 months, including current: 2026-08 through 2026-10" } };
    const html = renderToStaticMarkup(<Period definition={value} record={record} referenceMonth="2026-10" variant="label" />);
    expect(html).toContain("Benefit history: Last 3 months, including current: 2026-08 through 2026-10");
    expect(renderToStaticMarkup(<Period definition={value} variant="help" />)).toContain("Any selected benefit in any included month matches");
    expect(renderToStaticMarkup(<Period definition={definition} referenceMonth="2026-10" variant="label" />)).toContain("Benefit history: No benefit restriction");
  });
});
