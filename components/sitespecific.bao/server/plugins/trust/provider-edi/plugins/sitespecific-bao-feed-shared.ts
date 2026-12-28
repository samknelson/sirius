/**
 * Rules shared by the BAO Liberty, Omada and Progyny feeds. Kaiser and
 * HealthNet keep their legacy mappings and do not use this module.
 */
import {
  displayName,
  isQmscoRelation,
  padSsn,
  phoneDigits,
  str,
  type EdiMemberUnit,
  type EdiPerson,
  type EdiPostal,
} from "../../../../../../trust.providers.edi/server/plugins/trust/provider-edi/base";
import type { TrustProviderEdiContext } from "../../../../../../trust.providers.edi/server/plugins/trust/provider-edi/registry";

export type FeedRelationship = "self" | "spouse" | "child" | "qmscoChild" | "unknown";

/**
 * A dependent's relation-type Sirius ID. Domestic partners count as spouses.
 * Anything else, including an ex-spouse, is unknown and never presented as a
 * spouse or subscriber.
 */
export function dependentRelationship(siriusId: string | null): FeedRelationship {
  if (siriusId === "SP" || siriusId === "DP") return "spouse";
  if (isQmscoRelation(siriusId)) return "qmscoChild";
  if (siriusId && ["C", "AC", "SC", "H", "G"].includes(siriusId)) return "child";
  return "unknown";
}

/** One covered person, with the address and phone the feed reports for them. */
export interface FeedMember {
  pk: string;
  person: EdiPerson;
  isSubscriber: boolean;
  relationship: FeedRelationship;
  relationSiriusId: string | null;
  coverageStartYmd: string;
  isCobra: boolean;
  postal: EdiPostal | null;
  phoneNumber: string | null;
}

/**
 * The subscriber followed by the covered dependents. A dependent without their
 * own address or phone uses the subscriber's, except a QMSCO child.
 */
export function feedFamily(unit: EdiMemberUnit): FeedMember[] {
  const { wmb, subscriber } = unit;
  return [
    {
      pk: wmb.id,
      person: subscriber,
      isSubscriber: true,
      relationship: "self",
      relationSiriusId: null,
      coverageStartYmd: unit.coverageStartYmd,
      isCobra: unit.isCobra,
      postal: subscriber.postal,
      phoneNumber: subscriber.phoneNumber,
    },
    ...unit.dependents.map((dep): FeedMember => {
      const relationship = dependentRelationship(dep.relationSiriusId);
      const inherits = relationship !== "qmscoChild";
      return {
        pk: `${wmb.id}:${dep.relationId}`,
        person: dep,
        isSubscriber: false,
        relationship,
        relationSiriusId: dep.relationSiriusId,
        coverageStartYmd: dep.coverageStartYmd,
        isCobra: dep.isCobra,
        postal: dep.postal?.street ? dep.postal : inherits ? subscriber.postal : null,
        phoneNumber: phoneDigits(dep.phoneNumber)
          ? dep.phoneNumber
          : inherits ? subscriber.phoneNumber : null,
      };
    }),
  ];
}

/** `#####` or `#####-####`; anything else is blank. */
export function formatZip(postalCode: unknown): string {
  const digits = str(postalCode).replace(/\D/g, "");
  if (digits.length === 9) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return digits.length === 5 ? digits : "";
}

function dateParts(value: unknown): RegExpExecArray | null {
  return /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(str(value).slice(0, 10));
}

/** YYYY-MM-DD from a compact or ISO date; blank otherwise. */
export function isoDate(value: unknown): string {
  const parts = dateParts(value);
  return parts ? `${parts[1]}-${parts[2]}-${parts[3]}` : "";
}

/** mm/dd/ccyy from a compact or ISO date; blank otherwise. */
export function usDate(value: unknown): string {
  const parts = dateParts(value);
  return parts ? `${parts[2]}/${parts[3]}/${parts[1]}` : "";
}

export function last4Ssn(ssn: unknown): string {
  return padSsn(ssn).slice(-4);
}

export function memberLabel(person: EdiPerson): string {
  const id = person.workerSiriusId ? `Sirius ID ${person.workerSiriusId}` : `worker ${person.workerId ?? person.contactId}`;
  return [displayName(person), `(${id})`].filter(Boolean).join(" ");
}

/** Record one warning naming every required column left blank for a member. */
export function warnMissing(
  ctx: TrustProviderEdiContext,
  provider: string,
  member: FeedMember,
  values: Record<string, string>,
): void {
  const missing = Object.keys(values).filter((name) => !values[name]);
  if (!missing.length) return;
  const relationship = member.relationship === "unknown"
    ? ` Relationship type "${member.relationSiriusId ?? "not set"}" is not one this feed reports.`
    : "";
  ctx.runWarnings?.push(
    `${provider}: ${memberLabel(member.person)} is missing ${missing.join(", ")}.${relationship}`,
  );
}

/** Provider name and generation date. */
export function feedFilename(provider: string, extension: "txt" | "csv"): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `${provider}_${stamp}.${extension}`;
}

/** The benefit setting every one of these feeds requires; there is no default. */
export function benefitProperty(provider: string) {
  return {
    type: "string" as const,
    title: "Benefit Sirius ID",
    minLength: 1,
    description: `Sirius ID of the ${provider} trust benefit whose monthly benefit records populate the file.`,
  };
}

export const asOfInputSchema = {
  type: "object" as const,
  properties: {
    asOfDate: {
      type: "string" as const,
      format: "date",
      title: "As-of Date",
      description:
        "Include workers with a monthly benefit record in this date's month (defaults to today).",
    },
  },
};
