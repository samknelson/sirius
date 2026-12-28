/** Mappings of the three feeds that the shared conformance checks do not reach. */
import { describe, expect, it } from "vitest";
import "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-liberty";
import "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-omada";
import "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-progyny";
import { dependentRelationship, type FeedMember } from "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-feed-shared";
import { libertyTierName } from "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-liberty";
import { omadaDependentNumbers } from "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-omada";
import { effectiveBenefitSiriusIds } from "../../../trust.providers.edi/server/plugins/trust/provider-edi/base";
import {
  memberIdResolver,
  responsiblePartiesByDependent,
} from "../../../trust.providers.edi/server/plugins/trust/provider-edi/member-lookups";
import { ediReadFixture, requireEdiPlugin } from "../../../trust.providers.edi/tests/edi/fixtures/harness";

const member = (pk: string, relationship: FeedMember["relationship"], birthDate: string | null = null) =>
  ({ pk, relationship, person: { birthDate } }) as unknown as FeedMember;

describe("Liberty, Omada and Progyny mappings", () => {
  it("never presents an ex-spouse or unset relationship as a spouse or subscriber", () => {
    for (const code of ["EX", null, "", "ZZ"]) expect(dependentRelationship(code)).toBe("unknown");
    expect(["SP", "DP", "C", "H", "G", "QMSCO", "RP"].map(dependentRelationship))
      .toEqual(["spouse", "spouse", "child", "child", "child", "qmscoChild", "qmscoChild"]);
  });

  it("names the Liberty tier from the covered dependents", () => {
    const tier = (...kinds: FeedMember["relationship"][]) => libertyTierName(kinds.map((k) => member(k, k)));
    expect(tier("self", "unknown")).toBe("Employee Only");
    expect(tier("self", "spouse")).toBe("Employee + Spouse");
    expect(tier("self", "qmscoChild")).toBe("Employee + Child");
    expect(tier("self", "child", "child")).toBe("Employee + Children");
    expect(tier("self", "spouse", "child")).toBe("Employee + Family");
  });

  it("numbers Omada dependents from 3, oldest first, even without a spouse", () => {
    const numbers = omadaDependentNumbers([
      member("sub", "self", "1980-01-01"),
      member("young", "child", "2015-01-01"),
      member("ex", "unknown", "1981-01-01"),
      member("old", "qmscoChild", "2010-01-01"),
    ]);
    expect(Object.fromEntries(numbers)).toEqual({ sub: "1", old: "3", young: "4", ex: "" });
  });

  it("takes the first member ID source that matches, honouring its prefix", async () => {
    const person = { workerId: "w", workerSiriusId: "77", ssn: "1234567" };
    const fixture = ediReadFixture([[{ workerId: "w", typeName: "External ID", value: "X9" }]]);
    const resolve = await memberIdResolver(fixture.ctx, [person], [
      { source: "id-type:external id", prefix: "U" },
      { source: "sirius_id" },
      { source: "ssn" },
    ]);
    expect(resolve(person)).toBe("77");
    expect(resolve({ ...person, workerSiriusId: null })).toBe("001234567");
    expect(resolve({ workerId: "w", workerSiriusId: null, ssn: null })).toBe("");
  });

  it("picks one of several responsible parties and says so", async () => {
    const relation = (id: string, partyId: string, startYmd: string) => ({ id, fromWorkerId: "child", toWorkerId: partyId, startYmd });
    const fixture = ediReadFixture([
      [relation("a", "older", "2020-01-01"), relation("b", "newer", "2024-01-01")],
      [{ workerId: "newer", contactId: "c", givenName: "Pat", familyName: "Party" }],
      [],
      [],
    ]);
    const parties = await responsiblePartiesByDependent(fixture.ctx, ["child"]);
    expect(parties.get("child")).toMatchObject({ multiple: true, person: { familyName: "PARTY" } });
  });

  it("requires a configured benefit instead of falling back to one", () => {
    for (const id of ["liberty", "omada", "progyny"]) {
      const plugin = requireEdiPlugin(`sitespecific-bao-${id}`);
      expect(() => effectiveBenefitSiriusIds(ediReadFixture([]).ctx, plugin.benefitSiriusIds!))
        .toThrow("No benefit is configured");
    }
  });

  it("never asks for Omada terminations, even when the run policy enables them", async () => {
    const plugin = requireEdiPlugin("sitespecific-bao-omada");
    expect(plugin.inputSchema?.properties).not.toHaveProperty("explicitSubscriberTerminations");
    const fixture = ediReadFixture([[{ id: "benefit", siriusId: "OM" }], []]);
    fixture.ctx.configData = { benefitSiriusId: "OM" };
    fixture.ctx.terminationPolicy = { subscribers: true, dependents: true, months: 1 };
    // Only the active membership reads happen: no termination population.
    expect(await plugin.getPrimaryKeys!(fixture.ctx)).toEqual([]);
    fixture.assertReadsConsumed();
  });
});
