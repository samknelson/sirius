/** Read-only queries behind the EDI member lookups. */
import { and, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import {
  workers,
  workerIds,
  optionsWorkerIdType,
  optionsWorkerWs,
  optionsWorkerRelationType,
  optionsGender,
  workerRelations,
  workerWshDenorm,
  contacts,
  contactPostal,
  phoneNumbers,
} from "@shared/schema";
import type { storage } from "../../../../server/storage";

type ReadOnly = (typeof storage)["readOnly"];

export function readWorkerIdValues(readOnly: ReadOnly, ids: string[]) {
  return readOnly.query(async (db) =>
    db
      .select({ workerId: workerIds.workerId, typeName: optionsWorkerIdType.name, value: workerIds.value })
      .from(workerIds)
      .innerJoin(optionsWorkerIdType, eq(workerIds.typeId, optionsWorkerIdType.id))
      .where(inArray(workerIds.workerId, ids)),
  );
}

export function readCurrentWorkStatuses(readOnly: ReadOnly, ids: string[]) {
  return readOnly.query(async (db) =>
    db
      .select({ workerId: workerWshDenorm.workerId, name: optionsWorkerWs.name })
      .from(workerWshDenorm)
      .innerJoin(optionsWorkerWs, eq(workerWshDenorm.wsId, optionsWorkerWs.id))
      .where(inArray(workerWshDenorm.workerId, ids)),
  );
}

/** Relationships of one type, current on `today`, going from the given workers. */
export function readCurrentRelationsFrom(
  readOnly: ReadOnly,
  fromWorkerIds: string[],
  typeSiriusId: string,
  today: string,
) {
  return readOnly.query(async (db) =>
    db
      .select({
        id: workerRelations.id,
        fromWorkerId: workerRelations.worker1,
        toWorkerId: workerRelations.worker2,
        startYmd: workerRelations.startYmd,
      })
      .from(workerRelations)
      .innerJoin(optionsWorkerRelationType, eq(workerRelations.relationType, optionsWorkerRelationType.id))
      .where(
        and(
          inArray(workerRelations.worker1, fromWorkerIds),
          eq(optionsWorkerRelationType.siriusId, typeSiriusId),
          or(isNull(workerRelations.startYmd), lte(workerRelations.startYmd, today)),
          or(isNull(workerRelations.endYmd), gte(workerRelations.endYmd, today)),
        ),
      ),
  );
}

/** Demographics, primary postal address and primary phone of the given workers. */
export function readPeopleDetails(readOnly: ReadOnly, ids: string[]) {
  return readOnly.query(async (db) => {
    const people = await db
      .select({
        workerId: workers.id,
        ssn: workers.ssn,
        workerSiriusId: workers.siriusId,
        contactId: contacts.id,
        email: contacts.email,
        givenName: contacts.given,
        familyName: contacts.family,
        middleName: contacts.middle,
        birthDate: contacts.birthDate,
        genderCode: optionsGender.code,
      })
      .from(workers)
      .innerJoin(contacts, eq(workers.contactId, contacts.id))
      .leftJoin(optionsGender, eq(contacts.gender, optionsGender.id))
      .where(inArray(workers.id, ids));
    const contactIds = people.map((r) => r.contactId);
    const postals = await db
      .select({
        contactId: contactPostal.contactId,
        street: contactPostal.street,
        street2: contactPostal.street2,
        city: contactPostal.city,
        state: contactPostal.state,
        postalCode: contactPostal.postalCode,
      })
      .from(contactPostal)
      .where(
        and(
          inArray(contactPostal.contactId, contactIds),
          eq(contactPostal.isActive, true),
          eq(contactPostal.isPrimary, true),
        ),
      );
    const phones = await db
      .select({ contactId: phoneNumbers.contactId, phoneNumber: phoneNumbers.phoneNumber })
      .from(phoneNumbers)
      .where(
        and(
          inArray(phoneNumbers.contactId, contactIds),
          eq(phoneNumbers.isActive, true),
          eq(phoneNumbers.isPrimary, true),
        ),
      );
    return { people, postals, phones };
  });
}
