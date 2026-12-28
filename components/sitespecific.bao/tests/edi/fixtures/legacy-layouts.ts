import type { AddressContract } from "../../../../trust.providers.edi/tests/edi/fixtures/address-cases";
import type { LegacyCsvLayout, LegacyLayout } from "../../../../trust.providers.edi/tests/edi/fixtures/legacy-layouts";

/** Independent legacy PHP layouts; do not derive these from the serializers. */
export const BAO_LEGACY_LAYOUTS: Readonly<Record<string, LegacyLayout>> = {
  "sitespecific-bao-kaiser": {
    totalWidth: 1120,
    fields: [
      ["Region Code", 3], ["Record Type", 1], ["Customer ID", 9], ["Enrollment Unit", 4],
      ["FILLER1", 36], ["Activity Date", 8], ["Transaction Type", 1], ["Record Code", 1],
      ["FILLER2", 38], ["Last Name", 25], ["First Name", 25], ["Middle Name", 25],
      ["Account Role", 2], ["FILLER3", 10], ["Birth Date", 8], ["Marital Status", 2],
      ["FILLER4", 10], ["Gender", 2], ["FILLER5", 5], ["FILLER6", 1], ["FILLER7", 2],
      ["Subscriber SSN", 9], ["Member SSN", 9], ["FILLER8", 2], ["Employee ID", 9],
      ["Supplemental ID", 16], ["Employer ID", 4], ["Employment Status", 2],
      ["FILLER9", 5], ["Hire Date", 8], ["Home Phone", 10], ["Work", 10],
      ["FILLER10", 30], ["Address Line 1", 40], ["Address Line 2", 40],
      ["FILLER11", 30], ["City", 45], ["FILLER12", 45], ["State", 2], ["ZIP Code", 5],
      ["FILLER13", 2], ["ZIP Plus 4", 4], ["FILLER14", 45], ["Enrollment  Reason", 2],
      ["FILLER15", 10], ["Effective Date", 8], ["FILLER16", 8], ["FILLER17", 2],
      ["FILLER18", 10], ["Termination Date", 8], ["FILLER19", 2], ["FILLER20", 8],
      ["Current Eligibility Status", 1], ["Current Dues Amount", 7],
      ["Current Rate Code", 5], ["Retroactivity Date", 8],
      ["Retroactive Dues Amount", 7], ["Retroactive Rate Code", 5],
      ["Additional Retroactivity", 220], ["FILLER21", 7], ["Eligibility Date", 8],
      ["Dues Amount or Rate Code", 7], ["Eligibility Status", 1],
      ["Additional Eligibility Grid Information", 160], ["FILLER22", 36],
    ],
  },
  "sitespecific-bao-healthnet": {
    totalWidth: 349,
    fields: [
      ["Health Net Group Number", 6], ["Reserved 1", 2], ["File Date", 8],
      ["Transaction Type (Activity Flag)", 1], ["Coverage Begin Date", 8],
      ["Subscriber SSN", 9], ["Dependent SSN", 9], ["Member Type", 1],
      ["Reserved 2", 3], ["Last Name & Suffix", 17], ["First Name", 10],
      ["Middle Initial", 1], ["Gender", 1], ["Date of Birth", 8],
      ["Address Line 1", 25], ["Address Line 2", 25], ["City", 17], ["State", 2],
      ["Zip Code", 5], ["Zip Code +4 Extension", 4], ["Work Telephone", 10],
      ["Residence Telephone", 10], ["Provider ID", 4], ["Physician Last Name", 20],
      ["Physician First Name", 20], ["Physician Middle Initial", 1],
      ["4-Digit PPG ID", 4], ["6-Digit PCP ID", 6], ["Current Patient Indicator", 1],
      ["Hire Date", 8], ["Employee Number", 6], ["Department", 6],
      ["COBRA End Date", 6], ["Pay Status Code", 2], ["Contract Type", 1],
      ["Number Covered", 2], ["Coverage End Date", 8], ["Foreign Address Flag", 1],
      ["Correspondence Indicator", 3], ["Ethnicity Indicator", 3],
      ["Student Indicator", 1], ["Medicare Part A Indicator", 1],
      ["Medicare Part B Indicator", 1], ["Medicare Parts A & B Indicator", 1],
      ["Medicare Part D Indicator", 1], ["Disabled Indicator", 1], ["Filler 1", 13],
      ["Health Insurance Claim Number (for Medicare COB)", 13],
      ["Coordination of Benefits", 1], ["Insurance Line Code", 3],
      ["Current Premium Amount", 8], ["Retroactive Debit Amount", 8],
      ["Retroactive Credit Amount", 8], ["Record End Designator", 5],
    ],
  },
  // Carrier spec sheet, PLanID through RPDateOfBirth (custom field omitted; dates 10 wide).
  "sitespecific-bao-liberty": {
    totalWidth: 1019,
    fields: [
      ["PLanID", 30], ["SubscriberNumber", 30], ["Status", 30], ["TierName", 30],
      ["LastName", 35], ["FirstName", 25], ["MiddleName", 25], ["Address1", 55],
      ["Address2", 55], ["City", 30], ["State", 2], ["Zip", 15], ["County", 30],
      ["HomePhone", 80], ["Email", 80], ["Gender", 1], ["DateOfBirth", 10],
      ["RelationshipCode", 3], ["EffectiveDate", 10], ["TerminationDate", 10],
      ["ReinstatementDate", 10], ["PrimaryLanguage", 7], ["Ethnicity", 3],
      ["RPLastName", 35], ["RPFirstName", 25], ["RPMiddleName", 25], ["RPAddress1", 55],
      ["RPAddress2", 55], ["RPCity", 30], ["RPState", 2], ["RPZip", 15],
      ["RPHomePhone", 80], ["RPEmail", 80], ["RPGender", 1], ["RPDateOfBirth", 10],
    ],
  },
};

/** Column names transcribed from each carrier's spec sheet. */
export const BAO_LEGACY_CSV_LAYOUTS: Readonly<Record<string, LegacyCsvLayout>> = {
  "sitespecific-bao-omada": {
    columns: [
      "unique_id", "group_number", "dependent", "first_name", "middle_name", "last_name",
      "dob", "gender", "primary_phone", "mobile_phone", "address_1", "address_2", "city",
      "state", "zip", "email", "at_risk_htn", "at_risk_t1d", "at_risk_t2d", "at_risk_msk", "ssn",
    ],
  },
  "sitespecific-bao-progyny": {
    columns: [
      "member_id", "subscriber_id", "first_name", "last_name", "street_1", "street_2", "city",
      "postal_code", "date_of_birth", "coverage_start_date", "coverage_end_date", "gender",
      "relationship", "state", "country", "email", "phone", "health_plan_id", "last_4_ssn",
      "employment_start_date", "employment_end_date", "carrier_name", "health_plan_election",
      "health_plan_tier", "full_part_time", "department", "level", "cobra_status",
      "other_principal subdivision", "EEID", "account_key",
    ],
  },
};

const zipPlus4 = (postalCode: string) => postalCode.replace(/^(\d{5})-?(\d{4})$/, "$1-$2");

export const BAO_ADDRESS_CONTRACTS: Record<string, AddressContract> = {
  "sitespecific-bao-healthnet": { keys: ["street", "street2"], slots: [["Address Line 1", "Address Line 2"]], source: "own" },
  "sitespecific-bao-kaiser": { keys: ["street", "street2"], slots: [["Address Line 1", "Address Line 2"]], source: "own" },
  // Work status, then responsible parties of the QMSCO children.
  "sitespecific-bao-liberty": {
    keys: ["address1", "address2"], slots: [["Address1", "Address2"]], source: "qmsco-fallback", zip: zipPlus4, extraReads: 2,
  },
  // Worker ID types (the default sources include External ID).
  "sitespecific-bao-omada": {
    keys: ["address1", "address2"], slots: [["address_1", "address_2"]], source: "qmsco-fallback", zip: zipPlus4, extraReads: 1,
  },
  "sitespecific-bao-progyny": {
    keys: ["street1", "street2"], slots: [["street_1", "street_2"]], source: "qmsco-fallback", zip: zipPlus4, lineLimit: 70,
  },
};
