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
  phoneDigits,
  str,
  ymdCompact,
} from "../../../../../../trust.providers.edi/server/plugins/trust/provider-edi/base";
import {
  SSN_SOURCE,
  memberIdResolver,
  memberIdSourcesSchema,
  memberIdSourcesUiSchema,
  readMemberIdSources,
} from "../../../../../../trust.providers.edi/server/plugins/trust/provider-edi/member-lookups";
import {
  type FeedRelationship,
  asOfInputSchema,
  benefitProperty,
  feedFamily,
  feedFilename,
  formatZip,
  isoDate,
  last4Ssn,
  warnMissing,
} from "./sitespecific-bao-feed-shared";

/** BAO — Progyny eligibility CSV: one row per covered person. */
const CSV_FIELDS: EdiCsvField[] = [
  { name: "member_id", get: (r) => str(r.memberId) },
  { name: "subscriber_id", get: (r) => str(r.subscriberId) },
  { name: "first_name", get: (r) => str(r.firstName) },
  { name: "last_name", get: (r) => str(r.lastName) },
  { name: "street_1", get: (r) => str(r.street1) },
  { name: "street_2", get: (r) => str(r.street2) },
  { name: "city", get: (r) => str(r.city) },
  { name: "postal_code", get: (r) => str(r.zip) },
  { name: "date_of_birth", get: (r) => isoDate(r.birthDate) },
  { name: "coverage_start_date", get: (r) => isoDate(r.coverageStart) },
  { name: "coverage_end_date", get: (r) => isoDate(r.coverageEnd) },
  { name: "gender", get: (r) => str(r.gender) },
  { name: "relationship", get: (r) => str(r.relationship) },
  { name: "state", get: (r) => str(r.state) },
  { name: "country", get: (r) => str(r.country) },
  { name: "email", get: (r) => str(r.email) },
  { name: "phone", get: (r) => str(r.phone) },
  { name: "health_plan_id", get: (r) => str(r.healthPlanId) },
  { name: "last_4_ssn", get: (r) => str(r.last4Ssn) },
  { name: "employment_start_date" },
  { name: "employment_end_date" },
  { name: "carrier_name", get: (r) => str(r.carrierName) },
  { name: "health_plan_election", get: (r) => str(r.healthPlanElection) },
  { name: "health_plan_tier" },
  { name: "full_part_time" },
  { name: "department" },
  { name: "level" },
  { name: "cobra_status", get: (r) => str(r.cobraStatus) },
  { name: "other_principal subdivision" },
  { name: "EEID" },
  { name: "account_key", get: (r) => str(r.accountKey) },
];

const DEFAULTS = {
  healthPlanId: "MLK_EPO",
  healthPlanElection: "EPO",
  carrierName: "MLK",
  accountKey: "AC-167633",
};
const ID_SOURCES = [{ source: SSN_SOURCE }];

const RELATIONSHIPS: Record<FeedRelationship, string> = {
  self: "Subscriber",
  spouse: "Dependent",
  child: "Child",
  qmscoChild: "Child",
  unknown: "",
};

/** `1` followed by ten digits; anything else is blank. */
function formatPhone(value: unknown): string {
  const digits = phoneDigits(value);
  return digits.length === 10 ? `1${digits}` : "";
}

function setting(title: string, value: string, maxLength: number) {
  return { type: "string" as const, title, default: value, maxLength };
}

registerTrustProviderEdiPlugin({
  id: "sitespecific-bao-progyny",
  name: "BAO - Progyny Eligibility File",
  description:
    "CSV Progyny eligibility file: one row per subscriber and covered dependent with a " +
    "monthly record for the configured benefit in the as-of month.",
  requiredComponent: "sitespecific.bao",
  benefitSiriusIds: BENEFIT_FROM_CONFIG,
  outputFormat: "csv",
  ediFields: [],
  csvFields: CSV_FIELDS,
  configSchema: {
    type: "object",
    required: ["benefitSiriusId"],
    properties: {
      benefitSiriusId: benefitProperty("Progyny"),
      healthPlanId: setting("Health Plan ID", DEFAULTS.healthPlanId, 70),
      healthPlanElection: setting("Health Plan Election", DEFAULTS.healthPlanElection, 70),
      carrierName: setting("Carrier Name", DEFAULTS.carrierName, 70),
      accountKey: setting("Account Key", DEFAULTS.accountKey, 18),
      memberIdSources: memberIdSourcesSchema(ID_SOURCES),
    },
  },
  uiSchema: memberIdSourcesUiSchema,
  inputSchema: asOfInputSchema,
  getColumns() {
    return [
      { id: "relationship", header: "Relationship", type: "string", width: 110 },
      { id: "subscriberName", header: "Subscriber", type: "string", width: 200 },
      { id: "memberName", header: "Member", type: "string", width: 200 },
      { id: "memberId", header: "Member ID", type: "string", width: 120 },
      { id: "subscriberId", header: "Subscriber ID", type: "string", width: 120 },
      { id: "birthDate", header: "Birth Date", type: "string", width: 100 },
      { id: "gender", header: "Gender", type: "string", width: 80 },
      { id: "coverageStart", header: "Coverage Start", type: "string", width: 110 },
      { id: "coverageEnd", header: "Coverage End", type: "string", width: 110 },
      { id: "cobraStatus", header: "COBRA", type: "string", width: 80 },
      { id: "city", header: "City", type: "string", width: 130 },
      { id: "state", header: "State", type: "string", width: 60 },
    ];
  },

  async processBatch(keys, ctx) {
    const configured = (name: keyof typeof DEFAULTS, limit: number) =>
      (str(ctx.configData[name]) || DEFAULTS[name]).slice(0, limit);
    const units = await buildMemberUnits(keys, ctx);
    const families = units.map(feedFamily);
    const resolveId = await memberIdResolver(
      ctx,
      families.flat().map((m) => m.person),
      readMemberIdSources(ctx, ID_SOURCES),
    );
    const out: Array<Record<string, unknown>> = [];
    for (const [index, unit] of units.entries()) {
      const subscriberId = resolveId(unit.subscriber).slice(0, 255);
      for (const member of families[index]) {
        const { person, postal } = member;
        // Character limits are the Progyny specification's.
        const row = {
          pk: member.pk,
          subscriberName: displayName(unit.subscriber),
          memberName: displayName(person),
          memberId: resolveId(person).slice(0, 255),
          subscriberId,
          firstName: (person.givenName ?? "").slice(0, 40),
          lastName: (person.familyName ?? "").slice(0, 80),
          street1: (postal?.street ?? "").slice(0, 70),
          street2: (postal?.street2 ?? "").slice(0, 70),
          city: (postal?.city ?? "").slice(0, 35),
          zip: formatZip(postal?.postalCode),
          birthDate: ymdCompact(person.birthDate),
          coverageStart: ymdCompact(member.coverageStartYmd),
          // Monthly benefit records have no end date; active coverage is blank.
          coverageEnd: "",
          gender: person.genderCode === "M" || person.genderCode === "F" ? person.genderCode : "U",
          relationship: RELATIONSHIPS[member.relationship],
          state: (postal?.state ?? "").slice(0, 2),
          country: "USA",
          email: (person.email ?? "").slice(0, 80),
          phone: formatPhone(member.phoneNumber),
          healthPlanId: configured("healthPlanId", 70),
          last4Ssn: last4Ssn(person.ssn),
          carrierName: configured("carrierName", 70),
          healthPlanElection: configured("healthPlanElection", 70),
          cobraStatus: member.isCobra ? "COBRA" : "",
          accountKey: configured("accountKey", 18),
        };
        warnMissing(ctx, "Progyny", member, {
          member_id: row.memberId,
          subscriber_id: row.subscriberId,
          first_name: row.firstName,
          last_name: row.lastName,
          street_1: row.street1,
          city: row.city,
          postal_code: row.zip,
          date_of_birth: row.birthDate,
          coverage_start_date: row.coverageStart,
          relationship: row.relationship,
          state: row.state,
          email: row.email,
          phone: row.phone,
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
    return feedFilename("PROGYNY", "csv");
  },
});
