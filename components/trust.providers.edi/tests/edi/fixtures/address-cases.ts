import type { EdiPostal } from "../../../server/plugins/trust/provider-edi/base";
import type { TrustProviderEdiPlugin } from "../../../server/plugins/trust/provider-edi/registry";
import { ediReadFixture, segmentStartRow } from "./harness";

/**
 * Explicit address contract, independent of the plugin field getters.
 * A missing row property or a newly registered feed must fail, not skip.
 * Extra reserved address blocks are intentionally NOT populated.
 */
export interface AddressContract {
  keys: readonly string[];
  slots: readonly (readonly string[])[];
  source: "own" | "fallback" | "qmsco-fallback" | "none";
  /** The feed's own zip format, when it is not the first five digits. */
  zip?: (postalCode: string) => string;
  /** A character limit the feed's specification puts on each street line. */
  lineLimit?: number;
  /** Reads the feed makes after member assembly (each answered with no rows). */
  extraReads?: number;
}
export const ADDRESS_CONTRACTS: Record<string, AddressContract> = {
  "sitespecific-smf-carelon": { keys: ["address1", "address2"], slots: [["ADRLN1", "ADRLN2"]], source: "fallback" },
  "sitespecific-smf-delta": { keys: ["street", "street2"], slots: [["Mailing Address 1", "Mailing Address 2"]], source: "own" },
  "sitespecific-smf-dentwell": { keys: ["street", "street2"], slots: [["Address1", "Address2"]], source: "own" },
  "sitespecific-smf-expressscripts": { keys: ["street", "street2"], slots: [["Address #1", "Address #2"]], source: "own" },
  "sitespecific-smf-hinge": { keys: ["address1", "address2"], slots: [["address1", "address2"]], source: "qmsco-fallback" },
  "sitespecific-smf-local11": { keys: [], slots: [], source: "none" },
  "sitespecific-smf-mlk": { keys: ["address1"], slots: [["ADDR1"]], source: "qmsco-fallback" },
  "sitespecific-smf-vsp": { keys: ["street", "street2"], slots: [
    ["Subscriber Residence Address Line 1", "Subscriber Residence Address Line 2"],
    ["Subscriber Mailing Address Line 1", "Subscriber Mailing Address Line 2"],
  ], source: "own" },
};

export type AddressVariant = "punctuation" | "overflow" | "no-source";

/** Real buildMemberUnits + registered processBatch; only DB read answers are fictional. */
export async function mappedAddressCase(
  plugin: TrustProviderEdiPlugin,
  variant: AddressVariant,
  qmscoOnly = false,
  contracts: Readonly<Record<string, AddressContract>> = ADDRESS_CONTRACTS,
) {
  const contract = contracts[plugin.id];
  if (!contract) throw new Error(`Missing address contract for ${plugin.id}`);
  const postal = (label: string, second: string): EdiPostal => ({
    street: variant === "overflow" ? `${label} ${"First line ".repeat(8)}` : `12 ${label}, "Oak's" Way`,
    street2: variant === "overflow" ? `${second} ${"Second line ".repeat(8)}` : second,
    city: `${label} City`, state: "CA", postalCode: "90001-2345",
  });
  const subscriberPostal = variant === "no-source" ? null : postal("Subscriber", `Suite "S", 4's`);
  const ownPostal = variant === "no-source" ? null : postal("Dependent", `Unit "D", 9's${plugin.csvFields ? "\r\nRear" : ""}`);
  const noSecond = variant === "no-source" ? null : { ...postal("NoUnit", ""), street2: null };
  // The orphan unit must NEVER get appended to a subscriber's street.
  const incomplete = variant === "no-source" ? null : { ...postal("Incomplete", "ORPHAN UNIT"), street: null };
  const depPostals = [ownPostal, noSecond, incomplete, null, null, ownPostal];
  const relationCodes = ["SP", "C", "C", "QMSCO", "RP", "QMSCO"];
  const subscriber = {
    contactId: "sub-contact", workerSiriusId: "1234", ssn: "123456789",
    givenName: "Fictional", familyName: "Subscriber", birthDate: "1980-01-01", genderCode: "F",
  };
  const wmb = {
    id: "wmb", workerId: "sub-worker", benefitId: "benefit", employerId: null,
    sourceRelationId: null, year: 2026, month: 10,
  };
  const dependents = relationCodes.map((relationSiriusId, i) => ({
    ...subscriber, contactId: `dep-contact-${i}`, depWorkerId: `dep-worker-${i}`,
    depWmbId: `dep-wmb-${i}`, relationId: `rel-${i}`, sourceRelationId: `rel-${i}`,
    subscriberWorkerId: wmb.workerId, relationSiriusId, benefitId: wmb.benefitId, year: 2026, month: 10,
  }));
  const anchors = [wmb, ...dependents.map(d => ({ ...wmb, id: d.depWmbId, workerId: d.depWorkerId }))];
  const local11 = contract.source === "none";
  const fixture = ediReadFixture(local11 ? [[{
    id: "hours", workerId: "sub-worker", workerName: "Fictional Subscriber",
    workerSsn: subscriber.ssn, hoursYear: 2026, hoursMonth: 10, hoursAmt: 10,
  }]] : [
    [wmb], [{ id: "benefit", siriusId: plugin.benefitSiriusIds![0] }], dependents,
    anchors.map(a => segmentStartRow(a, { restart: 10 })),
    [],
    [subscriber], subscriberPostal ? [subscriberPostal] : [], [],
    ...depPostals.flatMap(p => [p ? [p] : [], []]),
    ...(/-(delta|expressscripts|carelon)$/.test(plugin.id) ? [[]] : []),
    ...Array.from({ length: contract.extraReads ?? 0 }, () => []),
  ]);
  if (qmscoOnly) fixture.ctx.input.qmsco = "include";
  const rows = await plugin.processBatch([local11 ? "hours" : wmb.id], fixture.ctx);
  fixture.assertReadsConsumed();
  const members = [
    { pk: "wmb", postal: subscriberPostal, qmsco: false },
    ...depPostals.map((p, i) => ({ pk: `wmb:rel-${i}`, postal: p, qmsco: ["QMSCO", "RP"].includes(relationCodes[i]) })),
  ].filter((m, i) => !plugin.id.endsWith("-expressscripts") || (qmscoOnly ? i > 0 && m.qmsco : !m.qmsco));
  const expected = local11 ? [] : members.map(m => {
    const selected = contract.source === "own" || m.postal?.street
      ? m.postal
      : contract.source === "qmsco-fallback" && m.qmsco ? null : subscriberPostal;
    const clean = (value: string | null | undefined) =>
      plugin.id.endsWith("-carelon") ? (value ?? "").replace(/['"]/g, "") : value ?? "";
    const lines = contract.keys.length === 1
      ? [[selected?.street, selected?.street2].filter(Boolean).join(", ")]
      : [clean(selected?.street), clean(selected?.street2)].map(line => line.slice(0, contract.lineLimit));
    return { pk: m.pk, lines, city: clean(selected?.city), state: selected?.state ?? "",
      zip: contract.zip ? contract.zip(selected?.postalCode ?? "") : (selected?.postalCode ?? "").replace(/\D/g, "").slice(0,
        plugin.id.endsWith("-delta") ? 15 : plugin.id.endsWith("-vsp") ? 10 : 5) };
  });
  return { ...fixture, rows, expected, contract };
}
