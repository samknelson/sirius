import {
  registerTrustProviderEdiPlugin,
} from "../../../../../../trust.providers.edi/server/plugins/trust/provider-edi/registry";
import {
  BENEFIT_FROM_CONFIG,
  type EdiCsvField,
  buildMemberUnits,
  displayName,
  encodeCsvHeaderRow,
  encodeCsvRow,
  padSsn,
  phoneDigits,
  str,
  ymdCompact,
} from "../../../../../../trust.providers.edi/server/plugins/trust/provider-edi/base";
import {
  SIRIUS_ID_SOURCE,
  idTypeSource,
  memberIdResolver,
  memberIdSourcesSchema,
  memberIdSourcesUiSchema,
  readMemberIdSources,
} from "../../../../../../trust.providers.edi/server/plugins/trust/provider-edi/member-lookups";
import {
  type FeedMember,
  asOfInputSchema,
  benefitProperty,
  feedFamily,
  feedFilename,
  formatZip,
  isoDate,
  warnMissing,
} from "./sitespecific-bao-feed-shared";

/**
 * BAO — Omada eligibility CSV: one row per covered person. The layout has no
 * end date, so the feed never emits termination rows.
 */
const CSV_FIELDS: EdiCsvField[] = [
  { name: "unique_id", get: (r) => str(r.uniqueId) },
  { name: "group_number", get: (r) => str(r.groupNumber) },
  { name: "dependent", get: (r) => str(r.dependent) },
  { name: "first_name", get: (r) => str(r.firstName) },
  { name: "middle_name", get: (r) => str(r.middleName) },
  { name: "last_name", get: (r) => str(r.lastName) },
  { name: "dob", get: (r) => isoDate(r.birthDate) },
  { name: "gender", get: (r) => str(r.gender) },
  { name: "primary_phone", get: (r) => str(r.phone) },
  { name: "mobile_phone" },
  { name: "address_1", get: (r) => str(r.address1) },
  { name: "address_2", get: (r) => str(r.address2) },
  { name: "city", get: (r) => str(r.city) },
  { name: "state", get: (r) => str(r.state) },
  { name: "zip", get: (r) => str(r.zip) },
  { name: "email", get: (r) => str(r.email) },
  { name: "at_risk_htn" },
  { name: "at_risk_t1d" },
  { name: "at_risk_t2d" },
  { name: "at_risk_msk" },
  { name: "ssn", get: (r) => str(r.ssn) },
];

const DEFAULT_GROUP_NUMBER = "BAO";
/** The legacy BPA ID (an External ID starting "U"), then the Sirius ID. */
const ID_SOURCES = [
  { source: idTypeSource("External ID"), prefix: "U" },
  { source: SIRIUS_ID_SOURCE },
];

/**
 * Family ordinal: subscriber 1, spouse or domestic partner 2, other dependents
 * from 3, oldest first. An unknown relationship gets no number.
 */
export function omadaDependentNumbers(family: readonly FeedMember[]): Map<string, string> {
  const birth = (m: FeedMember) => ymdCompact(m.person.birthDate) || "99999999";
  const numbers = new Map<string, string>();
  let next = 3;
  for (const member of [...family].sort((a, b) => birth(a).localeCompare(birth(b)) || a.pk.localeCompare(b.pk))) {
    numbers.set(
      member.pk,
      member.relationship === "self" ? "1"
        : member.relationship === "spouse" ? "2"
        : member.relationship === "unknown" ? ""
        : String(next++),
    );
  }
  return numbers;
}

function formatPhone(value: unknown): string {
  const digits = phoneDigits(value);
  return digits.length === 10 ? `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}` : "";
}

registerTrustProviderEdiPlugin({
  id: "sitespecific-bao-omada",
  name: "BAO - Omada Eligibility File",
  description:
    "CSV Omada eligibility file: one row per subscriber and covered dependent with a " +
    "monthly record for the configured benefit in the as-of month. No termination rows.",
  requiredComponent: "sitespecific.bao",
  benefitSiriusIds: BENEFIT_FROM_CONFIG,
  omitsTerminations: true,
  outputFormat: "csv",
  ediFields: [],
  csvFields: CSV_FIELDS,
  configSchema: {
    type: "object",
    required: ["benefitSiriusId"],
    properties: {
      benefitSiriusId: benefitProperty("Omada"),
      groupNumber: {
        type: "string",
        title: "Group Number",
        default: DEFAULT_GROUP_NUMBER,
        description: "Value of group_number on every row.",
      },
      memberIdSources: memberIdSourcesSchema(ID_SOURCES),
    },
  },
  uiSchema: memberIdSourcesUiSchema,
  inputSchema: asOfInputSchema,
  getColumns() {
    return [
      { id: "dependent", header: "Dependent", type: "string", width: 90 },
      { id: "subscriberName", header: "Subscriber", type: "string", width: 200 },
      { id: "memberName", header: "Member", type: "string", width: 200 },
      { id: "uniqueId", header: "Unique ID", type: "string", width: 120 },
      { id: "birthDate", header: "DOB", type: "string", width: 100 },
      { id: "gender", header: "Gender", type: "string", width: 80 },
      { id: "ssn", header: "SSN", type: "string", width: 100 },
      { id: "city", header: "City", type: "string", width: 130 },
      { id: "state", header: "State", type: "string", width: 60 },
    ];
  },

  async processBatch(keys, ctx) {
    const groupNumber = str(ctx.configData.groupNumber) || DEFAULT_GROUP_NUMBER;
    const units = await buildMemberUnits(keys, ctx);
    const resolveId = await memberIdResolver(
      ctx,
      units.map((u) => u.subscriber),
      readMemberIdSources(ctx, ID_SOURCES),
    );
    const out: Array<Record<string, unknown>> = [];
    for (const unit of units) {
      const uniqueId = resolveId(unit.subscriber);
      const family = feedFamily(unit);
      const numbers = omadaDependentNumbers(family);
      for (const member of family) {
        const { person, postal } = member;
        const row = {
          pk: member.pk,
          subscriberName: displayName(unit.subscriber),
          memberName: displayName(person),
          uniqueId,
          groupNumber,
          dependent: numbers.get(member.pk) ?? "",
          firstName: person.givenName ?? "",
          middleName: person.middleName ?? "",
          lastName: person.familyName ?? "",
          birthDate: ymdCompact(person.birthDate),
          gender: person.genderCode === "M" || person.genderCode === "F" ? person.genderCode : "N",
          phone: formatPhone(member.phoneNumber),
          address1: postal?.street ?? "",
          address2: postal?.street2 ?? "",
          city: postal?.city ?? "",
          state: postal?.state ?? "",
          zip: formatZip(postal?.postalCode),
          email: person.email ?? "",
          ssn: padSsn(person.ssn),
        };
        warnMissing(ctx, "Omada", member, {
          // One warning per family: the ID is the subscriber's.
          ...(member.isSubscriber ? { unique_id: row.uniqueId } : {}),
          dependent: row.dependent,
          first_name: row.firstName,
          last_name: row.lastName,
          dob: row.birthDate,
          address_1: row.address1,
          city: row.city,
          state: row.state,
          zip: row.zip,
          ssn: row.ssn,
        });
        out.push(row);
      }
    }
    return out;
  },

  encodeCsvHeaderRow() {
    return encodeCsvHeaderRow(CSV_FIELDS);
  },

  encodeRow(row) {
    return encodeCsvRow(CSV_FIELDS, row);
  },

  buildFilename() {
    return feedFilename("OMADA", "csv");
  },
});
