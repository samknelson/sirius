import {
  registerTrustProviderEdiPlugin,
} from "../../../../../../trust.providers.edi/server/plugins/trust/provider-edi/registry";
import {
  BENEFIT_FROM_CONFIG,
  type EdiField,
  buildMemberUnits,
  displayName,
  encodeFixedWidthRow,
  phoneDigits,
  str,
  ymdCompact,
} from "../../../../../../trust.providers.edi/server/plugins/trust/provider-edi/base";
import {
  SSN_SOURCE,
  currentWorkStatusNames,
  memberIdResolver,
  memberIdSourcesSchema,
  memberIdSourcesUiSchema,
  readMemberIdSources,
  responsiblePartiesByDependent,
  type ResponsibleParty,
} from "../../../../../../trust.providers.edi/server/plugins/trust/provider-edi/member-lookups";
import {
  type FeedMember,
  type FeedRelationship,
  asOfInputSchema,
  benefitProperty,
  feedFamily,
  feedFilename,
  formatZip,
  memberLabel,
  usDate,
  warnMissing,
} from "./sitespecific-bao-feed-shared";

/**
 * BAO — Liberty Dental eligibility file: fixed-width, one record per covered
 * person, no file header or trailer.
 */
const EDI_FIELDS: EdiField[] = [
  { name: "PLanID", width: 30, get: (r) => str(r.planId) },
  { name: "SubscriberNumber", width: 30, get: (r) => str(r.subscriberNumber) },
  { name: "Status", width: 30, get: (r) => str(r.status) },
  { name: "TierName", width: 30, get: (r) => str(r.tierName) },
  { name: "LastName", width: 35, get: (r) => str(r.lastName) },
  { name: "FirstName", width: 25, get: (r) => str(r.firstName) },
  { name: "MiddleName", width: 25, get: (r) => str(r.middleName) },
  { name: "Address1", width: 55, get: (r) => str(r.address1) },
  { name: "Address2", width: 55, get: (r) => str(r.address2) },
  { name: "City", width: 30, get: (r) => str(r.city) },
  { name: "State", width: 2, get: (r) => str(r.state) },
  { name: "Zip", width: 15, get: (r) => str(r.zip) },
  { name: "County", width: 30 },
  { name: "HomePhone", width: 80, get: (r) => str(r.phone) },
  { name: "Email", width: 80, get: (r) => str(r.email) },
  { name: "Gender", width: 1, get: (r) => str(r.gender) },
  { name: "DateOfBirth", width: 10, get: (r) => usDate(r.birthDate) },
  { name: "RelationshipCode", width: 3, get: (r) => str(r.relationshipCode) },
  { name: "EffectiveDate", width: 10, get: (r) => usDate(r.coverageStart) },
  { name: "TerminationDate", width: 10, get: (r) => usDate(r.coverageEnd) },
  { name: "ReinstatementDate", width: 10 },
  { name: "PrimaryLanguage", width: 7 },
  { name: "Ethnicity", width: 3 },
  { name: "RPLastName", width: 35, get: (r) => str(r.rpLastName) },
  { name: "RPFirstName", width: 25, get: (r) => str(r.rpFirstName) },
  { name: "RPMiddleName", width: 25, get: (r) => str(r.rpMiddleName) },
  { name: "RPAddress1", width: 55, get: (r) => str(r.rpAddress1) },
  { name: "RPAddress2", width: 55, get: (r) => str(r.rpAddress2) },
  { name: "RPCity", width: 30, get: (r) => str(r.rpCity) },
  { name: "RPState", width: 2, get: (r) => str(r.rpState) },
  { name: "RPZip", width: 15, get: (r) => str(r.rpZip) },
  { name: "RPHomePhone", width: 80, get: (r) => str(r.rpPhone) },
  { name: "RPEmail", width: 80, get: (r) => str(r.rpEmail) },
  { name: "RPGender", width: 1, get: (r) => str(r.rpGender) },
  { name: "RPDateOfBirth", width: 10, get: (r) => usDate(r.rpBirthDate) },
];

const DEFAULT_PLAN_ID = "SMUHH";
const ID_SOURCES = [{ source: SSN_SOURCE }];

const RELATIONSHIP_CODES: Record<FeedRelationship, string> = {
  self: "18",
  spouse: "01",
  child: "19",
  qmscoChild: "G8",
  unknown: "",
};

/** Tier from the dependents covered by this benefit; the same on every family row. */
export function libertyTierName(family: readonly Pick<FeedMember, "relationship">[]): string {
  const spouse = family.some((m) => m.relationship === "spouse");
  const children = family.filter((m) => m.relationship === "child" || m.relationship === "qmscoChild").length;
  if (spouse) return children ? "Employee + Family" : "Employee + Spouse";
  if (!children) return "Employee Only";
  return children === 1 ? "Employee + Child" : "Employee + Children";
}

function genderCode(code: string | null): string {
  return code === "M" || code === "F" ? code : "U";
}

/** The RP block; every column is blank when there is no responsible party. */
function responsiblePartyFields(party: ResponsibleParty | undefined) {
  const person = party?.person;
  return {
    rpLastName: person?.familyName ?? "",
    rpFirstName: person?.givenName ?? "",
    rpMiddleName: person?.middleName ?? "",
    rpAddress1: person?.postal?.street ?? "",
    rpAddress2: person?.postal?.street2 ?? "",
    rpCity: person?.postal?.city ?? "",
    rpState: person?.postal?.state ?? "",
    rpZip: formatZip(person?.postal?.postalCode),
    rpPhone: phoneDigits(person?.phoneNumber),
    rpEmail: person?.email ?? "",
    rpGender: person ? genderCode(person.genderCode) : "",
    rpBirthDate: ymdCompact(person?.birthDate),
  };
}

registerTrustProviderEdiPlugin({
  id: "sitespecific-bao-liberty",
  name: "BAO - Liberty Dental Eligibility File",
  description:
    "Fixed-width Liberty Dental eligibility file: one record per subscriber and covered " +
    "dependent with a monthly record for the configured benefit in the as-of month.",
  requiredComponent: "sitespecific.bao",
  benefitSiriusIds: BENEFIT_FROM_CONFIG,
  ediFields: EDI_FIELDS,
  configSchema: {
    type: "object",
    required: ["benefitSiriusId"],
    properties: {
      benefitSiriusId: benefitProperty("Liberty"),
      planId: {
        type: "string",
        title: "Plan ID",
        default: DEFAULT_PLAN_ID,
        description: "Liberty plan or group identifier on every record.",
      },
      memberIdSources: memberIdSourcesSchema(ID_SOURCES),
    },
  },
  uiSchema: memberIdSourcesUiSchema,
  inputSchema: asOfInputSchema,
  getColumns() {
    return [
      { id: "relationshipCode", header: "Relationship", type: "string", width: 100 },
      { id: "subscriberName", header: "Subscriber", type: "string", width: 200 },
      { id: "memberName", header: "Member", type: "string", width: 200 },
      { id: "subscriberNumber", header: "Subscriber Number", type: "string", width: 140 },
      { id: "status", header: "Status", type: "string", width: 100 },
      { id: "tierName", header: "Tier", type: "string", width: 160 },
      { id: "birthDate", header: "Birth Date", type: "string", width: 100 },
      { id: "gender", header: "Gender", type: "string", width: 80 },
      { id: "coverageStart", header: "Coverage Start", type: "string", width: 110 },
      { id: "coverageEnd", header: "Coverage End", type: "string", width: 110 },
      { id: "city", header: "City", type: "string", width: 130 },
      { id: "state", header: "State", type: "string", width: 60 },
      { id: "rpLastName", header: "RP Last Name", type: "string", width: 140 },
      { id: "rpFirstName", header: "RP First Name", type: "string", width: 140 },
    ];
  },

  async processBatch(keys, ctx) {
    const planId = str(ctx.configData.planId) || DEFAULT_PLAN_ID;
    const units = await buildMemberUnits(keys, ctx);
    const families = units.map(feedFamily);
    const resolveId = await memberIdResolver(
      ctx,
      units.map((u) => u.subscriber),
      readMemberIdSources(ctx, ID_SOURCES),
    );
    const statuses = await currentWorkStatusNames(ctx, units.map((u) => u.wmb.workerId));
    const responsibleParties = await responsiblePartiesByDependent(
      ctx,
      families.flat().flatMap((m) => (m.relationship === "qmscoChild" && m.person.workerId ? [m.person.workerId] : [])),
    );

    const out: Array<Record<string, unknown>> = [];
    for (const [index, unit] of units.entries()) {
      const family = families[index];
      const subscriberNumber = resolveId(unit.subscriber);
      const status = (statuses.get(unit.wmb.workerId) ?? "").toUpperCase();
      const tierName = libertyTierName(family);
      for (const member of family) {
        const { person, postal } = member;
        let party: ResponsibleParty | undefined;
        if (member.relationship === "qmscoChild") {
          party = responsibleParties.get(person.workerId ?? "");
          if (!party) {
            ctx.runWarnings?.push(`Liberty: ${memberLabel(person)} is a QMSCO child with no current Responsible Party.`);
          } else if (party.multiple) {
            ctx.runWarnings?.push(
              `Liberty: ${memberLabel(person)} has several current Responsible Parties; used ${memberLabel(party.person)}.`,
            );
          }
        }
        const row = {
          pk: member.pk,
          subscriberName: displayName(unit.subscriber),
          memberName: displayName(person),
          planId,
          subscriberNumber,
          status,
          tierName,
          lastName: person.familyName ?? "",
          firstName: person.givenName ?? "",
          middleName: person.middleName ?? "",
          address1: postal?.street ?? "",
          address2: postal?.street2 ?? "",
          city: postal?.city ?? "",
          state: postal?.state ?? "",
          zip: formatZip(postal?.postalCode),
          phone: phoneDigits(member.phoneNumber),
          email: person.email ?? "",
          gender: genderCode(person.genderCode),
          birthDate: ymdCompact(person.birthDate),
          relationshipCode: RELATIONSHIP_CODES[member.relationship],
          coverageStart: ymdCompact(member.coverageStartYmd),
          // Monthly benefit records have no end date; active coverage is blank.
          coverageEnd: "",
          ...responsiblePartyFields(party),
        };
        warnMissing(ctx, "Liberty", member, {
          // One warning per family: the number is the subscriber's.
          ...(member.isSubscriber ? { SubscriberNumber: row.subscriberNumber, Status: row.status } : {}),
          LastName: row.lastName,
          FirstName: row.firstName,
          Address1: row.address1,
          City: row.city,
          State: row.state,
          Zip: row.zip,
          DateOfBirth: row.birthDate,
          RelationshipCode: row.relationshipCode,
          EffectiveDate: row.coverageStart,
        });
        out.push(row);
      }
    }
    return out;
  },

  encodeRow(row) {
    return encodeFixedWidthRow(EDI_FIELDS, row);
  },

  buildFilename() {
    return feedFilename("LIBERTY", "txt");
  },
});
