/**
 * Carrier-neutral member lookups that the shared member model does not carry:
 * configurable member ID sources, current work status, and the responsible
 * party of a dependent. Any carrier feed can use them on top of
 * `buildMemberUnits`.
 */
import type { JsonSchema } from "@shared/json-schema-form";
import { getTodayYmd } from "@shared/utils/date";
import { padSsn, uppercaseEdiText, type EdiPerson } from "./base";
import type { TrustProviderEdiContext } from "./registry";
import {
  readCurrentRelationsFrom,
  readCurrentWorkStatuses,
  readPeopleDetails,
  readWorkerIdValues,
} from "../../../storage/member-lookups";

// ---------------------------------------------------------------------------
// Member ID sources
// ---------------------------------------------------------------------------

/** `ssn`, `sirius_id`, or `id-type:<worker ID type name, lower-cased>`. */
export interface MemberIdSource {
  source: string;
  /** When set, the source only matches a value that starts with it. */
  prefix?: string;
}

export const SSN_SOURCE = "ssn";
export const SIRIUS_ID_SOURCE = "sirius_id";
const ID_TYPE_PREFIX = "id-type:";

/** Stable across databases, unlike a worker ID type's row id. */
export function idTypeSource(typeName: string): string {
  return `${ID_TYPE_PREFIX}${typeName.trim().toLowerCase()}`;
}

/** Endpoint listing the choices of the source picker. */
export const MEMBER_ID_SOURCES_ENDPOINT = "/api/trust-provider-edi/member-id-sources";

export function memberIdSourcesSchema(defaults: readonly MemberIdSource[]): JsonSchema {
  return {
    type: "array",
    title: "Member ID Sources",
    description:
      "Tried in order; the first source with a value (and the required prefix, when set) is the member's ID.",
    minItems: 1,
    default: defaults.map((d) => ({ ...d })),
    items: {
      type: "object",
      required: ["source"],
      properties: {
        source: { type: "string", title: "Source", "x-options-endpoint": MEMBER_ID_SOURCES_ENDPOINT },
        prefix: { type: "string", title: "Required Prefix" },
      },
    },
  };
}

/** The picker sits inside array rows, where it is not inferred from the schema. */
export const memberIdSourcesUiSchema = {
  memberIdSources: { items: { source: { "ui:widget": "remoteOptions" } } },
};

export function readMemberIdSources(
  ctx: TrustProviderEdiContext,
  defaults: readonly MemberIdSource[],
): readonly MemberIdSource[] {
  const configured = ctx.configData?.memberIdSources;
  if (!Array.isArray(configured) || !configured.length) return defaults;
  return configured as MemberIdSource[];
}

type IdentifiedPerson = Pick<EdiPerson, "workerId" | "workerSiriusId" | "ssn">;

/**
 * Resolve each person's member ID from the ordered sources. Returns a function
 * answering "" when no source matches.
 */
export async function memberIdResolver(
  ctx: TrustProviderEdiContext,
  people: readonly IdentifiedPerson[],
  sources: readonly MemberIdSource[],
): Promise<(person: IdentifiedPerson) => string> {
  const ids = [...new Set(people.map((p) => p.workerId).filter((v): v is string => !!v))];
  const byType = new Map<string, string[]>();
  if (ids.length && sources.some((s) => s.source.startsWith(ID_TYPE_PREFIX))) {
    const rows = await readWorkerIdValues(ctx.storage.readOnly, ids);
    for (const row of rows) {
      const key = `${row.workerId}|${idTypeSource(row.typeName)}`;
      const list = byType.get(key) ?? [];
      list.push(row.value.trim());
      byType.set(key, list.sort());
    }
  }
  return (person) => {
    for (const { source, prefix } of sources) {
      const candidates =
        source === SSN_SOURCE ? [padSsn(person.ssn)]
        : source === SIRIUS_ID_SOURCE ? [person.workerSiriusId?.trim() ?? ""]
        : byType.get(`${person.workerId}|${source}`) ?? [];
      const match = candidates.find((v) => v && (!prefix || v.startsWith(prefix)));
      if (match) return match;
    }
    return "";
  };
}

// ---------------------------------------------------------------------------
// Current work status
// ---------------------------------------------------------------------------

/** Current work status name by worker id; workers without one are absent. */
export async function currentWorkStatusNames(
  ctx: TrustProviderEdiContext,
  ids: readonly string[],
): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await readCurrentWorkStatuses(ctx.storage.readOnly, [...new Set(ids)]);
  return new Map(rows.map((r) => [r.workerId, r.name]));
}

// ---------------------------------------------------------------------------
// Responsible party
// ---------------------------------------------------------------------------

/** Relation-type Sirius ID of "Responsible Party". */
const RESPONSIBLE_PARTY_TYPE = "RP";

export interface ResponsibleParty {
  person: EdiPerson;
  /** Several different workers are current; `person` was picked from them. */
  multiple: boolean;
}

/**
 * The current responsible party of each dependent: a relationship of type
 * "Responsible Party" going FROM the dependent (worker 1) TO another worker
 * (worker 2), who need not be related to any subscriber. Several current ones
 * resolve to the latest start date, then the lowest relationship id.
 */
export async function responsiblePartiesByDependent(
  ctx: TrustProviderEdiContext,
  dependentIds: readonly string[],
): Promise<Map<string, ResponsibleParty>> {
  const result = new Map<string, ResponsibleParty>();
  if (!dependentIds.length) return result;
  const relations = await readCurrentRelationsFrom(
    ctx.storage.readOnly,
    [...new Set(dependentIds)],
    RESPONSIBLE_PARTY_TYPE,
    getTodayYmd(),
  );
  if (!relations.length) return result;
  relations.sort(
    (a, b) => (b.startYmd ?? "").localeCompare(a.startYmd ?? "") || a.id.localeCompare(b.id),
  );
  const picked = new Map<string, { partyId: string; multiple: boolean }>();
  for (const relation of relations) {
    const current = picked.get(relation.fromWorkerId);
    if (!current) picked.set(relation.fromWorkerId, { partyId: relation.toWorkerId, multiple: false });
    else if (current.partyId !== relation.toWorkerId) current.multiple = true;
  }
  const people = await loadPeople(ctx, [...new Set([...picked.values()].map((p) => p.partyId))]);
  for (const [dependentId, { partyId, multiple }] of picked) {
    const person = people.get(partyId);
    if (person) result.set(dependentId, { person, multiple });
  }
  return result;
}

/** Workers outside the member units, in the same shape and casing as members. */
async function loadPeople(ctx: TrustProviderEdiContext, ids: string[]): Promise<Map<string, EdiPerson>> {
  const { people, postals, phones } = await readPeopleDetails(ctx.storage.readOnly, ids);
  const postalByContact = new Map(postals.map((p) => [p.contactId, p]));
  const phoneByContact = new Map(phones.map((p) => [p.contactId, p.phoneNumber]));
  return new Map(
    people.map((r) => [
      r.workerId,
      {
        ...r,
        givenName: uppercaseEdiText(r.givenName),
        familyName: uppercaseEdiText(r.familyName),
        middleName: uppercaseEdiText(r.middleName),
        email: uppercaseEdiText(r.email),
        postal: postalByContact.get(r.contactId) ?? null,
        phoneNumber: phoneByContact.get(r.contactId) ?? null,
      },
    ]),
  );
}
