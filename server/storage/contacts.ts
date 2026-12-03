import { deleteCoverageSpansForWorkers } from "./trust/coverage-span-invalidation";
import { getClient, onAfterCommit, runInTransaction } from './transaction-context';
import { eventBus, EventType } from '../services/event-bus';
import {
  contacts,
  contactPostal,
  phoneNumbers,
  optionsGender,
  trustProviderContacts,
  employerContacts,
  workers,
  workerRelations,
  trustWmb,
  type Contact,
  type InsertContact,
  type ContactPostal,
  type InsertContactPostal,
  type PhoneNumber,
  type InsertPhoneNumber,
} from "@shared/schema";
import { eq, and, ne, desc, sql, or, ilike, inArray, isNull } from "drizzle-orm";
import { withStorageLogging, type StorageLoggingConfig } from "./middleware/logging";
import { provenanceModifiedDate } from "./system/entity-metadata-order";
import { entityMetadataStorage } from "./system/entity-metadata";
import { runOutsideTransaction } from "./transaction-context";
import { getRequestContext } from "../middleware/request-context";
import { 
  type ValidationError,
  createStorageValidator
} from "./utils/validation";
import { parseYmdParts } from '@shared/utils/date';
import { normalizeContactEmail } from "@shared/utils/contact-email";

async function invalidateContactIdentityAccess(): Promise<void> {
  // Identity can affect worker, employer and delegated policies, not just contact.edit.
  const { invalidateAccessCache } = await import("../services/access-policy-evaluator");
  onAfterCommit(() => invalidateAccessCache({}));
}
import { tableExists } from "./utils";
import {
  affectedWorkerBenefitRoleHistoryWorkers,
  enqueueWorkerBenefitRoleHistoryInvalidations,
} from "./trust/worker-benefit-role-history-invalidation";

export const addressValidate = createStorageValidator<InsertContactPostal, ContactPostal, {}>(
  (data, existing) => {
    const errors: ValidationError[] = [];
    
    const isPrimary = data.isPrimary !== undefined ? data.isPrimary : existing?.isPrimary;
    const isActive = data.isActive !== undefined ? data.isActive : existing?.isActive;
    const wasActive = existing?.isActive;
    const wasPrimary = existing?.isPrimary;
    
    if (!existing) {
      if (isPrimary && isActive === false) {
        errors.push({ 
          field: 'isPrimary', 
          code: 'INACTIVE_PRIMARY', 
          message: "Cannot create an inactive address as primary. Either activate the address or don't set it as primary." 
        });
      }
    } else {
      if (wasPrimary && isActive === false) {
        errors.push({ 
          field: 'isActive', 
          code: 'DEACTIVATE_PRIMARY', 
          message: "Cannot deactivate a primary address. Set another address as primary first." 
        });
      }
      
      if (!wasActive && data.isPrimary === true) {
        errors.push({ 
          field: 'isPrimary', 
          code: 'INACTIVE_PRIMARY', 
          message: "Cannot set an inactive address as primary. Activate the address first." 
        });
      }
    }
    
    if (errors.length > 0) return { ok: false, errors };
    return { ok: true, value: {} };
  }
);

export const phoneValidate = createStorageValidator<InsertPhoneNumber, PhoneNumber, {}>(
  (data, existing) => {
    const errors: ValidationError[] = [];
    
    const isPrimary = data.isPrimary !== undefined ? data.isPrimary : existing?.isPrimary;
    const isActive = data.isActive !== undefined ? data.isActive : existing?.isActive;
    const wasActive = existing?.isActive;
    const wasPrimary = existing?.isPrimary;
    
    if (!existing) {
      if (isPrimary && isActive === false) {
        errors.push({ 
          field: 'isPrimary', 
          code: 'INACTIVE_PRIMARY', 
          message: "Cannot create an inactive phone number as primary. Either activate the phone number or don't set it as primary." 
        });
      }
    } else {
      if (wasPrimary && isActive === false) {
        errors.push({ 
          field: 'isActive', 
          code: 'DEACTIVATE_PRIMARY', 
          message: "Cannot deactivate a primary phone number. Set another phone number as primary first." 
        });
      }
      
      if (!wasActive && data.isPrimary === true) {
        errors.push({ 
          field: 'isPrimary', 
          code: 'INACTIVE_PRIMARY', 
          message: "Cannot set an inactive phone number as primary. Activate the phone number first." 
        });
      }
    }
    
    if (errors.length > 0) return { ok: false, errors };
    return { ok: true, value: {} };
  }
);

export const emailValidate = createStorageValidator<{ email: string | null }, never, { email: string | null }>(
  (data) => {
    const errors: ValidationError[] = [];
    const cleanEmail = data.email?.trim() ?? "";
    
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      errors.push({ 
        field: 'email', 
        code: 'INVALID_FORMAT', 
        message: "Invalid email format" 
      });
    }
    
    if (errors.length > 0) return { ok: false, errors };
    return { ok: true, value: { email: cleanEmail || null } };
  }
);

export const birthDateValidate = createStorageValidator<{ birthDate: string | null }, never, { birthDate: string | null }>(
  (data) => {
    const errors: ValidationError[] = [];
    const birthDate = data.birthDate;
    
    if (birthDate) {
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRegex.test(birthDate)) {
        errors.push({ 
          field: 'birthDate', 
          code: 'INVALID_FORMAT', 
          message: "Invalid date format. Expected YYYY-MM-DD" 
        });
      } else {
        const { year, month, day } = parseYmdParts(birthDate);
        
        if (month < 1 || month > 12) {
          errors.push({ 
            field: 'birthDate', 
            code: 'INVALID_MONTH', 
            message: "Invalid month. Must be between 1 and 12" 
          });
        } else {
          const daysInMonth = [31, (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
          if (day < 1 || day > daysInMonth[month - 1]) {
            errors.push({ 
              field: 'birthDate', 
              code: 'INVALID_DAY', 
              message: `Invalid day. Must be between 1 and ${daysInMonth[month - 1]} for the given month` 
            });
          }
        }
      }
    }
    
    if (errors.length > 0) return { ok: false, errors };
    return { ok: true, value: { birthDate: birthDate || null } };
  }
);

export type AddressSource = "worker_self" | "employer_feed" | "admin" | "import" | "system";
export type DeliverabilityStatus = "unknown" | "verified" | "undeliverable" | "vacant" | "returned_mail";

const TERMINAL_DELIVERABILITY_STATUSES: DeliverabilityStatus[] = ["undeliverable", "vacant", "returned_mail"];

/**
 * Emit `CONTACT_ELIGIBILITY_SAVED` after the current transaction commits.
 * Fired ONLY for contact edits that can affect trust eligibility: birth-date
 * changes (read by Ageout) and changes to the contact's primary postal
 * address situation, including geocode completion (read by the geographic
 * eligibility rules). Name / phone / email edits must NOT call this.
 */
function emitContactEligibilitySaved(contactId: string, field: 'birthDate' | 'address'): void {
  onAfterCommit(() => {
    void eventBus.emit(EventType.CONTACT_ELIGIBILITY_SAVED, { contactId, field });
  });
}

// Address Storage Interface
export interface AddressStorage {
  getAllContactPostal(): Promise<ContactPostal[]>;
  getContactPostal(id: string): Promise<ContactPostal | undefined>;
  getContactPostalByContact(contactId: string): Promise<ContactPostal[]>;
  createContactPostal(address: InsertContactPostal): Promise<ContactPostal>;
  updateContactPostal(id: string, address: Partial<InsertContactPostal>): Promise<ContactPostal | undefined>;
  deleteContactPostal(id: string): Promise<boolean>;
  setAddressAsPrimary(addressId: string, contactId: string): Promise<ContactPostal | undefined>;
  findMatchingAddress(contactId: string, street: string, city: string, state: string, postalCode: string, country?: string, street2?: string | null): Promise<ContactPostal | undefined>;
  /**
   * Three outcomes, and the caller is told which: a new address (`isNew`), a
   * matched address the call also changed (`changed` — promoted to primary,
   * re-sourced, or given the coordinates it lacked), or a matched address
   * nothing was written to (neither). The record's history is written from
   * this answer, so an outcome that wrote nothing must not claim otherwise.
   */
  createOrMatchAddress(
    contactId: string,
    addressData: { street: string; street2?: string | null; city: string; state: string; postalCode: string; country: string },
    source: AddressSource,
    metadata?: { friendlyName?: string; latitude?: number; longitude?: number; accuracy?: string },
  ): Promise<{ address: ContactPostal; isNew: boolean; changed: boolean }>;
  listActiveMissingCoordinates(): Promise<ContactPostal[]>;
  markUndeliverable(addressId: string): Promise<ContactPostal | undefined>;
  updateDeliverabilityStatus(addressId: string, status: DeliverabilityStatus, lastVerifiedAt?: Date): Promise<ContactPostal | undefined>;
}

function normalizeAddressField(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.,#]/g, "");
}

// Phone Number Storage Interface
export interface PhoneNumberStorage {
  getAllPhoneNumbers(): Promise<PhoneNumber[]>;
  getPhoneNumber(id: string): Promise<PhoneNumber | undefined>;
  getPhoneNumbersByContact(contactId: string): Promise<PhoneNumber[]>;
  createPhoneNumber(phoneNumber: InsertPhoneNumber): Promise<PhoneNumber>;
  updatePhoneNumber(id: string, phoneNumber: Partial<InsertPhoneNumber>): Promise<PhoneNumber | undefined>;
  deletePhoneNumber(id: string): Promise<boolean>;
  setPhoneNumberAsPrimary(phoneNumberId: string, contactId: string): Promise<PhoneNumber | undefined>;
}

export interface ContactSearchResult {
  id: string;
  displayName: string | null;
  email: string | null;
  given: string | null;
  family: string | null;
  primaryPhone: string | null;
  primaryAddress: string | null;
}

// Contact Storage Interface
export interface ContactStorage {
  getContact(id: string): Promise<Contact | undefined>;
  getContactByEmail(email: string): Promise<Contact | undefined>;
  searchWithPrimaryContactInfo(query: string, limit: number): Promise<ContactSearchResult[]>;
  getExistingIds(ids: string[]): Promise<string[]>;
  createContact(contact: InsertContact): Promise<Contact>;
  updateName(contactId: string, name: string): Promise<Contact | undefined>;
  updateNameComponents(contactId: string, components: {
    title?: string;
    given?: string;
    middle?: string;
    family?: string;
    generational?: string;
    credentials?: string;
  }): Promise<Contact | undefined>;
  updateEmail(contactId: string, email: string | null): Promise<Contact | undefined>;
  updateBirthDate(contactId: string, birthDate: string | null): Promise<Contact | undefined>;
  updateGender(contactId: string, gender: string | null, genderNota: string | null): Promise<Contact | undefined>;
  deleteContact(id: string): Promise<boolean>;
}

// Combined Contacts Storage Interface
export interface ContactsStorage {
  getContact(id: string): Promise<Contact | undefined>;
  getContactByEmail(email: string): Promise<Contact | undefined>;
  searchWithPrimaryContactInfo(query: string, limit: number): Promise<ContactSearchResult[]>;
  getExistingIds(ids: string[]): Promise<string[]>;
  createContact(contact: InsertContact): Promise<Contact>;
  updateName(contactId: string, name: string): Promise<Contact | undefined>;
  updateNameComponents(contactId: string, components: {
    title?: string;
    given?: string;
    middle?: string;
    family?: string;
    generational?: string;
    credentials?: string;
  }): Promise<Contact | undefined>;
  updateEmail(contactId: string, email: string | null): Promise<Contact | undefined>;
  updateBirthDate(contactId: string, birthDate: string | null): Promise<Contact | undefined>;
  updateGender(contactId: string, gender: string | null, genderNota: string | null): Promise<Contact | undefined>;
  deleteContact(id: string): Promise<boolean>;
  addresses: AddressStorage;
  phoneNumbers: PhoneNumberStorage;
}

// Create Address Storage implementation
/**
 * Report a change to addresses OTHER than the record the logged storage
 * method is about.
 *
 * The logging middleware maintains one provenance row per call: the record
 * the method names. A primary-flag flip reaches a contact's other addresses
 * in the same save, and the middleware cannot see those — so the code that
 * makes the change says so itself. This is not decoration: the
 * replacement-primary choice below asks provenance which address changed most
 * recently, and before the bespoke `updated_at` column was retired the same
 * statement bumped it on every row it touched. An address that quietly lost
 * its primary flag must not look untouched.
 *
 * Same discipline as the middleware's own write: scheduled by the COMMIT (a
 * flip that rolls back never happened), run outside the caller's transaction
 * on its own connection, and best effort — provenance never costs the save.
 * The person is the effective actor the log entry would name.
 */
function recordAddressChanges(addressIds: string[]): void {
  if (addressIds.length === 0) return;
  const at = new Date();
  const actorId = getRequestContext()?.userId ?? null;
  onAfterCommit(() => {
    setImmediate(() => {
      void runOutsideTransaction(async () => {
        for (const entityId of addressIds) {
          try {
            await entityMetadataStorage.recordMutation({
              tableName: "contact_postal",
              entityId,
              at,
              actorId,
            });
          } catch (error) {
            console.error("Error recording address provenance:", error);
          }
        }
      });
    });
  });
}

/**
 * Take the primary flag off a contact's addresses, optionally sparing one,
 * and report the rows it actually reached.
 *
 * Every "unset the other primary" statement goes through here rather than
 * being written out at each call site, so none of them can forget that the
 * rows they flip have a history of their own. Narrowed to rows that hold the
 * flag: setting `false` on an address that was already not primary is not a
 * change, and must not be reported as one.
 */
async function clearPrimaryAddresses(
  contactId: string,
  options?: { except?: string },
): Promise<void> {
  const conditions = [
    eq(contactPostal.contactId, contactId),
    eq(contactPostal.isPrimary, true),
  ];
  if (options?.except) {
    conditions.push(ne(contactPostal.id, options.except));
  }
  const flipped = await getClient()
    .update(contactPostal)
    .set({ isPrimary: false })
    .where(and(...conditions))
    .returning({ id: contactPostal.id });
  recordAddressChanges(flipped.map(row => row.id));
}

/**
 * Give the primary flag to one address and report the change.
 *
 * For the flows that promote a REPLACEMENT — a sibling the caller's method is
 * not about, so the middleware files no provenance for it.
 */
async function promoteAddressToPrimary(addressId: string): Promise<void> {
  await getClient()
    .update(contactPostal)
    .set({ isPrimary: true })
    .where(eq(contactPostal.id, addressId));
  recordAddressChanges([addressId]);
}

export function createAddressStorage(): AddressStorage {
  return {
    async getAllContactPostal(): Promise<ContactPostal[]> {
      const client = getClient();
      return await client.select().from(contactPostal);
    },

    async getContactPostal(id: string): Promise<ContactPostal | undefined> {
      const client = getClient();
      const [address] = await client.select().from(contactPostal).where(eq(contactPostal.id, id));
      return address || undefined;
    },

    async getContactPostalByContact(contactId: string): Promise<ContactPostal[]> {
      const client = getClient();
      return await client.select().from(contactPostal).where(eq(contactPostal.contactId, contactId)).orderBy(desc(contactPostal.isPrimary));
    },

    async createContactPostal(data: InsertContactPostal): Promise<ContactPostal> {
      data = { ...data, street2: data.street2?.trim() || null };
      const client = getClient();
      addressValidate.validateOrThrow(data);

      if (data.isPrimary) {
        await clearPrimaryAddresses(data.contactId);
      }

      const [address] = await client
        .insert(contactPostal)
        .values(data)
        .returning();
      // A new primary address changes the contact's primary-address
      // situation (and demoted any previous primary above).
      if (address?.isPrimary) {
        emitContactEligibilitySaved(address.contactId, 'address');
      }
      return address;
    },

    async updateContactPostal(id: string, addressUpdate: Partial<InsertContactPostal>): Promise<ContactPostal | undefined> {
      const client = getClient();
      const [currentAddress] = await client.select().from(contactPostal).where(eq(contactPostal.id, id));
      if (!currentAddress) {
        throw new Error("Address not found");
      }

      const immutableFields = ["street", "street2", "city", "state", "postalCode", "country"] as const;
      const updateKeys = Object.keys(addressUpdate);
      const attemptedImmutable = immutableFields.filter(f => updateKeys.includes(f));
      if (attemptedImmutable.length > 0) {
        throw new Error(`Address fields are immutable and cannot be changed: ${attemptedImmutable.join(", ")}. Create a new address record instead.`);
      }
      const sanitized = { ...addressUpdate };

      addressValidate.validateOrThrow(sanitized, currentAddress);

      if (sanitized.isPrimary && !currentAddress.isPrimary) {
        if (TERMINAL_DELIVERABILITY_STATUSES.includes(currentAddress.deliverabilityStatus as DeliverabilityStatus)) {
          throw new Error("Cannot set an undeliverable address as primary.");
        }

        const allAddresses = await client.select().from(contactPostal).where(eq(contactPostal.contactId, currentAddress.contactId));
        const currentPrimary = allAddresses.find(a => a.isPrimary && a.id !== id);
        if (currentPrimary?.source === "worker_self" && currentAddress.source !== "worker_self") {
          throw new Error("Cannot override a worker-reported primary address. Only a worker_self address can replace it.");
        }

        await clearPrimaryAddresses(currentAddress.contactId, { except: id });
      }

      // An update naming no fields writes nothing. It used to write
      // `updated_at` and nothing else; with that column gone there is no
      // statement left to run, and the caller still gets the record back.
      if (Object.keys(sanitized).length === 0) {
        return currentAddress;
      }

      const [address] = await client
        .update(contactPostal)
        .set(sanitized)
        .where(eq(contactPostal.id, id))
        .returning();

      // Eligibility-relevant only when the contact's PRIMARY address
      // situation changed: this row became/stopped being primary, or a
      // primary row's coordinates (geocode completion) or active flag
      // changed. Ordinary edits to non-primary rows do not emit.
      if (address) {
        const primaryChanged = currentAddress.isPrimary !== address.isPrimary;
        const coordsChanged =
          currentAddress.latitude !== address.latitude ||
          currentAddress.longitude !== address.longitude;
        const activeChanged = currentAddress.isActive !== address.isActive;
        if (
          primaryChanged ||
          ((currentAddress.isPrimary || address.isPrimary) && (coordsChanged || activeChanged))
        ) {
          emitContactEligibilitySaved(address.contactId, 'address');
        }
      }

      return address || undefined;
    },

    async deleteContactPostal(id: string): Promise<boolean> {
      const client = getClient();
      const [currentAddress] = await client.select().from(contactPostal).where(eq(contactPostal.id, id));
      if (!currentAddress) return false;
      const wasPrimary = currentAddress.isPrimary;
      const [updated] = await client
        .update(contactPostal)
        .set({ isActive: false, isPrimary: false })
        .where(eq(contactPostal.id, id))
        .returning();
      if (!updated) return false;

      if (wasPrimary) {
        // Recency comes from the record's provenance now that the table keeps
        // no `updated_at` of its own. It is the same question asked of the
        // framework the rest of the app reads, with one honest difference: a
        // bulk statement that swept every row of this contact is not a change
        // to any one address, so "most recently changed" means the record
        // someone actually edited. Ordered in SQL, with the id as a tiebreak,
        // so an address whose provenance has not landed does not jump the
        // queue.
        const remaining = await client.select().from(contactPostal)
          .where(and(eq(contactPostal.contactId, currentAddress.contactId), eq(contactPostal.isActive, true)))
          .orderBy(sql`${provenanceModifiedDate("contact_postal", contactPostal.id)} DESC NULLS LAST, ${contactPostal.id} ASC`);
        const deliverable = remaining
          .filter(a => !TERMINAL_DELIVERABILITY_STATUSES.includes(a.deliverabilityStatus as DeliverabilityStatus));
        // Worker_self priority then recency: pick most-recently-changed worker_self if any, else most-recent overall.
        const workerSelf = deliverable.find(a => a.source === "worker_self");
        const best = workerSelf || deliverable[0];
        if (best) {
          await promoteAddressToPrimary(best.id);
        }
        // The primary address was deactivated (and possibly replaced by a
        // promoted successor) — the contact's primary situation changed.
        emitContactEligibilitySaved(currentAddress.contactId, 'address');
      }

      return true;
    },

    async setAddressAsPrimary(addressId: string, contactId: string): Promise<ContactPostal | undefined> {
      const client = getClient();
      const [targetAddress] = await client.select().from(contactPostal).where(eq(contactPostal.id, addressId));
      if (!targetAddress) {
        throw new Error("Address not found");
      }

      addressValidate.validateOrThrow({ isPrimary: true }, targetAddress);

      if (TERMINAL_DELIVERABILITY_STATUSES.includes(targetAddress.deliverabilityStatus as DeliverabilityStatus)) {
        throw new Error("Cannot set an undeliverable address as primary.");
      }

      const allAddresses = await client.select().from(contactPostal).where(eq(contactPostal.contactId, contactId));
      const currentPrimary = allAddresses.find(a => a.isPrimary && a.id !== addressId);

      if (currentPrimary?.source === "worker_self" && targetAddress.source !== "worker_self") {
        throw new Error("Cannot override a worker-reported primary address. Only a worker_self address can replace it.");
      }

      await clearPrimaryAddresses(contactId, { except: addressId });

      const [address] = await client
        .update(contactPostal)
        .set({ isPrimary: true })
        .where(and(eq(contactPostal.id, addressId), eq(contactPostal.contactId, contactId)))
        .returning();

      if (address && !targetAddress.isPrimary) {
        emitContactEligibilitySaved(contactId, 'address');
      }

      return address || undefined;
    },

    async findMatchingAddress(contactId, street, city, state, postalCode, country?: string, street2?: string | null) {
      const client = getClient();
      const existing = await client.select().from(contactPostal).where(eq(contactPostal.contactId, contactId));
      const normStreet = normalizeAddressField(street);
      const normCity = normalizeAddressField(city);
      const normState = normalizeAddressField(state);
      const normZip = postalCode.replace(/\D/g, "").substring(0, 5);
      const normCountry = country ? normalizeAddressField(country) : undefined;

      return existing.find(a => {
        return a.isActive
          && normalizeAddressField(a.street) === normStreet
          && (a.street2?.trim() || "") === (street2?.trim() || "")
          && normalizeAddressField(a.city) === normCity
          && normalizeAddressField(a.state) === normState
          && a.postalCode.replace(/\D/g, "").substring(0, 5) === normZip
          && (normCountry === undefined || normalizeAddressField(a.country) === normCountry);
      });
    },

    async createOrMatchAddress(contactId, addressData, source, metadata) {
      const existing = await this.findMatchingAddress(
        contactId,
        addressData.street,
        addressData.city,
        addressData.state,
        addressData.postalCode,
        addressData.country,
        addressData.street2,
      );

      if (existing) {
        const matchUpdates: Partial<InsertContactPostal> = {};

        // Only allow promotion to primary if matched address is itself deliverable.
        const matchedIsTerminal = TERMINAL_DELIVERABILITY_STATUSES.includes(existing.deliverabilityStatus as DeliverabilityStatus);

        if (source === "worker_self") {
          matchUpdates.source = "worker_self";
          if (!existing.isPrimary && !matchedIsTerminal) {
            await clearPrimaryAddresses(contactId, { except: existing.id });
            matchUpdates.isPrimary = true;
          }
        }

        // Backfill coordinates onto a matched record that lacks them. Address
        // fields are immutable, so re-saving an address "matches" the existing
        // row; this is how a previously un-geocoded address gets coordinates.
        // Coordinates are not immutable, and we never overwrite existing ones.
        if (existing.latitude == null && metadata?.latitude != null) {
          matchUpdates.latitude = metadata.latitude;
        }
        if (existing.longitude == null && metadata?.longitude != null) {
          matchUpdates.longitude = metadata.longitude;
        }
        if (existing.accuracy == null && metadata?.accuracy != null) {
          matchUpdates.accuracy = metadata.accuracy;
        }

        // A match that changes nothing writes nothing. This used to be
        // impossible — every match bumped `updated_at`, so the set was never
        // empty — and re-saving an address the contact already has is now
        // exactly that: no change to record.
        if (Object.keys(matchUpdates).length === 0) {
          return { address: existing, isNew: false, changed: false };
        }

        const [updated] = await getClient()
          .update(contactPostal)
          .set(matchUpdates)
          .where(eq(contactPostal.id, existing.id))
          .returning();
        // Emit when the match was promoted to primary, or when coordinates
        // were backfilled onto a row that is (or just became) primary —
        // this is the "geocoding completed" path for re-saved addresses.
        const coordsBackfilled =
          matchUpdates.latitude !== undefined || matchUpdates.longitude !== undefined;
        if (
          matchUpdates.isPrimary === true ||
          ((existing.isPrimary || updated?.isPrimary) && coordsBackfilled)
        ) {
          emitContactEligibilitySaved(contactId, 'address');
        }
        return { address: updated, isNew: false, changed: true };
      }

      const allAddresses = await this.getContactPostalByContact(contactId);
      const currentPrimary = allAddresses.find(a => a.isPrimary);

      let makePrimary = false;
      let needsReview = false;

      const currentPrimaryIsTerminal = currentPrimary && TERMINAL_DELIVERABILITY_STATUSES.includes(currentPrimary.deliverabilityStatus as DeliverabilityStatus);
      const currentPrimaryIsWorkerSelf = currentPrimary?.source === "worker_self";

      if (!currentPrimary) {
        makePrimary = true;
      } else if (source === "worker_self") {
        makePrimary = true;
      } else if (currentPrimaryIsTerminal) {
        makePrimary = true;
      } else if (source === "admin") {
        if (currentPrimaryIsWorkerSelf) {
          needsReview = true;
        } else {
          makePrimary = true;
        }
      } else if (source === "employer_feed") {
        needsReview = true;
      }

      const address = await this.createContactPostal({
        contactId,
        street: addressData.street,
        street2: addressData.street2,
        city: addressData.city,
        state: addressData.state,
        postalCode: addressData.postalCode,
        country: addressData.country,
        isPrimary: makePrimary,
        isActive: true,
        source,
        needsReview,
        ...(metadata?.friendlyName ? { friendlyName: metadata.friendlyName } : {}),
        ...(metadata?.latitude != null ? { latitude: metadata.latitude } : {}),
        ...(metadata?.longitude != null ? { longitude: metadata.longitude } : {}),
        ...(metadata?.accuracy ? { accuracy: metadata.accuracy } : {}),
      });

      return { address, isNew: true, changed: true };
    },

    async listActiveMissingCoordinates(): Promise<ContactPostal[]> {
      const client = getClient();
      return await client
        .select()
        .from(contactPostal)
        .where(and(
          eq(contactPostal.isActive, true),
          or(isNull(contactPostal.latitude), isNull(contactPostal.longitude)),
        ));
    },

    async markUndeliverable(addressId: string): Promise<ContactPostal | undefined> {
      const client = getClient();
      const [currentAddress] = await client.select().from(contactPostal).where(eq(contactPostal.id, addressId));
      if (!currentAddress) {
        throw new Error("Address not found");
      }

      const existingStatus = currentAddress.deliverabilityStatus as DeliverabilityStatus;
      const statusToSet: DeliverabilityStatus = TERMINAL_DELIVERABILITY_STATUSES.includes(existingStatus) ? existingStatus : "undeliverable";

      const [updated] = await client
        .update(contactPostal)
        .set({
          deliverabilityStatus: statusToSet,
          ...(currentAddress.isPrimary ? { isPrimary: false } : {}),
        })
        .where(eq(contactPostal.id, addressId))
        .returning();

      if (currentAddress.isPrimary) {
        // Most-recently-changed first, read from provenance now that the
        // table keeps no `updated_at` of its own — the same ordering
        // `deleteContactPostal` uses to choose a replacement primary, for the
        // same reason. The id keeps the order total when two rows share a
        // stamp or have none yet.
        const allAddresses = await client.select().from(contactPostal)
          .where(eq(contactPostal.contactId, currentAddress.contactId))
          .orderBy(sql`${provenanceModifiedDate("contact_postal", contactPostal.id)} DESC NULLS LAST, ${contactPostal.id} ASC`);

        const nextBest = allAddresses.find(a =>
          a.id !== addressId
          && a.isActive
          && !TERMINAL_DELIVERABILITY_STATUSES.includes(a.deliverabilityStatus as DeliverabilityStatus)
        );

        if (nextBest) {
          await clearPrimaryAddresses(currentAddress.contactId, { except: nextBest.id });
          await promoteAddressToPrimary(nextBest.id);
        }
        // The primary address was demoted (and possibly replaced) — the
        // contact's primary-address situation changed.
        emitContactEligibilitySaved(currentAddress.contactId, 'address');
      }

      return updated || undefined;
    },

    async updateDeliverabilityStatus(addressId: string, status: DeliverabilityStatus, lastVerifiedAt?: Date): Promise<ContactPostal | undefined> {
      const client = getClient();
      const updateFields: Partial<InsertContactPostal> = {
        deliverabilityStatus: status,
      };
      if (lastVerifiedAt) {
        updateFields.lastVerifiedAt = lastVerifiedAt;
      }
      const [updated] = await client
        .update(contactPostal)
        .set(updateFields)
        .where(eq(contactPostal.id, addressId))
        .returning();
      return updated || undefined;
    },
  };
}

// Create Phone Number Storage implementation
export function createPhoneNumberStorage(): PhoneNumberStorage {
  return {
    async getAllPhoneNumbers(): Promise<PhoneNumber[]> {
      const client = getClient();
      return await client.select().from(phoneNumbers);
    },

    async getPhoneNumber(id: string): Promise<PhoneNumber | undefined> {
      const client = getClient();
      const [phoneNumber] = await client.select().from(phoneNumbers).where(eq(phoneNumbers.id, id));
      return phoneNumber || undefined;
    },

    async getPhoneNumbersByContact(contactId: string): Promise<PhoneNumber[]> {
      const client = getClient();
      return await client.select().from(phoneNumbers).where(eq(phoneNumbers.contactId, contactId)).orderBy(desc(phoneNumbers.isPrimary));
    },

    async createPhoneNumber(insertPhoneNumber: InsertPhoneNumber): Promise<PhoneNumber> {
      const client = getClient();
      phoneValidate.validateOrThrow(insertPhoneNumber);

      if (insertPhoneNumber.isPrimary) {
        await client
          .update(phoneNumbers)
          .set({ isPrimary: false })
          .where(eq(phoneNumbers.contactId, insertPhoneNumber.contactId));
      }
      
      const [phoneNumber] = await client
        .insert(phoneNumbers)
        .values(insertPhoneNumber)
        .returning();
      return phoneNumber;
    },

    async updatePhoneNumber(id: string, phoneNumberUpdate: Partial<InsertPhoneNumber>): Promise<PhoneNumber | undefined> {
      const client = getClient();
      const [currentPhoneNumber] = await client.select().from(phoneNumbers).where(eq(phoneNumbers.id, id));
      if (!currentPhoneNumber) {
        throw new Error("Phone number not found");
      }

      phoneValidate.validateOrThrow(phoneNumberUpdate, currentPhoneNumber);

      if (phoneNumberUpdate.isPrimary) {
        await client
          .update(phoneNumbers)
          .set({ isPrimary: false })
          .where(eq(phoneNumbers.contactId, currentPhoneNumber.contactId));
      }
      
      const [phoneNumber] = await client
        .update(phoneNumbers)
        .set(phoneNumberUpdate)
        .where(eq(phoneNumbers.id, id))
        .returning();
      
      return phoneNumber || undefined;
    },

    async deletePhoneNumber(id: string): Promise<boolean> {
      const client = getClient();
      const result = await client.delete(phoneNumbers).where(eq(phoneNumbers.id, id)).returning();
      return result.length > 0;
    },

    async setPhoneNumberAsPrimary(phoneNumberId: string, contactId: string): Promise<PhoneNumber | undefined> {
      const client = getClient();
      const [currentPhoneNumber] = await client.select().from(phoneNumbers).where(eq(phoneNumbers.id, phoneNumberId));
      if (!currentPhoneNumber) {
        throw new Error("Phone number not found");
      }

      phoneValidate.validateOrThrow({ isPrimary: true }, currentPhoneNumber);

      await client
        .update(phoneNumbers)
        .set({ isPrimary: false })
        .where(eq(phoneNumbers.contactId, contactId));
      
      const [phoneNumber] = await client
        .update(phoneNumbers)
        .set({ isPrimary: true })
        .where(and(eq(phoneNumbers.id, phoneNumberId), eq(phoneNumbers.contactId, contactId)))
        .returning();
      
      return phoneNumber || undefined;
    }
  };
}

/**
 * Canonicalize a name component by capitalizing the first letter and making the rest lowercase
 * Examples: "JOE" -> "Joe", "joe" -> "Joe", "SMITH" -> "Smith"
 */
function canonicalizeName(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

/**
 * Trim a name component but preserve its original capitalization
 * Examples: "III" -> "III", "Ph.D." -> "Ph.D.", "Jr." -> "Jr."
 */
function trimName(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed;
}

// Create Contact Storage implementation
export function createContactStorage(): ContactStorage {
  return {
    async getContact(id: string): Promise<Contact | undefined> {
      const client = getClient();
      const [contact] = await client.select().from(contacts).where(eq(contacts.id, id));
      return contact || undefined;
    },

    async getContactByEmail(email: string): Promise<Contact | undefined> {
      const normalized = normalizeContactEmail(email);
      if (!normalized) return undefined;
      const client = getClient();
      const matches = await client
        .select()
        .from(contacts)
        .where(
          and(
            sql`${contacts.email} IS NOT NULL`,
            sql`lower(nullif(btrim(${contacts.email}), '')) = lower(${normalized})`
          )
        );
      if (matches.length > 1) throw new Error("Ambiguous contact email identity");
      return matches[0];
    },

    async getExistingIds(ids: string[]): Promise<string[]> {
      if (ids.length === 0) return [];
      const client = getClient();
      const rows = await client
        .select({ id: contacts.id })
        .from(contacts)
        .where(inArray(contacts.id, ids));
      return rows.map((r) => r.id);
    },

    async searchWithPrimaryContactInfo(query: string, limit: number): Promise<ContactSearchResult[]> {
      const client = getClient();
      const term = `%${query}%`;

      const rows = await client
        .select({
          id: contacts.id,
          displayName: contacts.displayName,
          email: contacts.email,
          given: contacts.given,
          family: contacts.family,
        })
        .from(contacts)
        .where(
          or(
            ilike(contacts.displayName, term),
            ilike(contacts.email, term),
            ilike(contacts.given, term),
            ilike(contacts.family, term),
          )
        )
        .limit(limit);

      const contactIds = rows.map((r) => r.id).filter(Boolean);
      if (contactIds.length === 0) {
        return rows.map((r) => ({ ...r, primaryPhone: null, primaryAddress: null }));
      }

      let phones: { contactId: string; number: string; isPrimary: boolean }[] = [];
      let addrs: { contactId: string; street: string; street2: string | null; city: string; state: string; isPrimary: boolean }[] = [];

      try {
        phones = await client
          .select({
            contactId: phoneNumbers.contactId,
            number: phoneNumbers.phoneNumber,
            isPrimary: phoneNumbers.isPrimary,
          })
          .from(phoneNumbers)
          .where(and(inArray(phoneNumbers.contactId, contactIds), eq(phoneNumbers.isActive, true)));
      } catch (_e) {}

      try {
        addrs = await client
          .select({
            contactId: contactPostal.contactId,
            street: contactPostal.street,
            street2: contactPostal.street2,
            city: contactPostal.city,
            state: contactPostal.state,
            isPrimary: contactPostal.isPrimary,
          })
          .from(contactPostal)
          .where(and(inArray(contactPostal.contactId, contactIds), eq(contactPostal.isActive, true)));
      } catch (_e) {}

      const phoneMap = new Map<string, string>();
      for (const p of phones) {
        if (!phoneMap.has(p.contactId) || p.isPrimary) {
          phoneMap.set(p.contactId, p.number);
        }
      }

      const addrMap = new Map<string, string>();
      for (const a of addrs) {
        if (!addrMap.has(a.contactId) || a.isPrimary) {
          addrMap.set(a.contactId, [a.street, a.street2, a.city, a.state].filter(Boolean).join(", "));
        }
      }

      return rows.map((r) => ({
        ...r,
        primaryPhone: phoneMap.get(r.id) || null,
        primaryAddress: addrMap.get(r.id) || null,
      }));
    },

    async createContact(insertContact: InsertContact): Promise<Contact> {
      const client = getClient();
      // Import the generateDisplayName function
      const { generateDisplayName } = await import("@shared/schema");
      
      // Canonicalize name components (capitalize first letter, rest lowercase)
      // EXCEPT generational suffix and credentials which preserve original capitalization
      const canonicalized = {
        title: canonicalizeName(insertContact.title),
        given: canonicalizeName(insertContact.given),
        middle: canonicalizeName(insertContact.middle),
        family: canonicalizeName(insertContact.family),
        generational: trimName(insertContact.generational),
        credentials: trimName(insertContact.credentials),
      };
      
      // Generate display name from canonicalized components (or use provided displayName)
      const displayName = insertContact.displayName || generateDisplayName(canonicalized);
      
      const [contact] = await client
        .insert(contacts)
        .values({
          ...insertContact,
          email: normalizeContactEmail(insertContact.email),
          title: canonicalized.title,
          given: canonicalized.given,
          middle: canonicalized.middle,
          family: canonicalized.family,
          generational: canonicalized.generational,
          credentials: canonicalized.credentials,
          displayName,
        })
        .returning();
      await invalidateContactIdentityAccess();
      return contact;
    },

    async updateName(contactId: string, name: string): Promise<Contact | undefined> {
      const client = getClient();
      // For simple name input, parse into given/family names
      const nameParts = name.trim().split(' ');
      const given = nameParts[0] || '';
      const family = nameParts.slice(1).join(' ') || '';
      
      // Canonicalize the parsed name components
      const canonicalizedGiven = canonicalizeName(given);
      const canonicalizedFamily = canonicalizeName(family);
      
      // Generate display name from canonicalized components
      const displayName = [canonicalizedGiven, canonicalizedFamily].filter(Boolean).join(' ');
      
      // Update the contact's name components
      const [contact] = await client
        .update(contacts)
        .set({
          given: canonicalizedGiven,
          family: canonicalizedFamily,
          displayName,
        })
        .where(eq(contacts.id, contactId))
        .returning();
      
      return contact || undefined;
    },

    async updateNameComponents(
      contactId: string,
      components: {
        title?: string;
        given?: string;
        middle?: string;
        family?: string;
        generational?: string;
        credentials?: string;
      }
    ): Promise<Contact | undefined> {
      const client = getClient();
      // Import the generateDisplayName function
      const { generateDisplayName } = await import("@shared/schema");
      
      // Canonicalize name components (capitalize first letter, rest lowercase)
      // EXCEPT generational suffix and credentials which preserve original capitalization
      const canonicalized = {
        title: canonicalizeName(components.title),
        given: canonicalizeName(components.given),
        middle: canonicalizeName(components.middle),
        family: canonicalizeName(components.family),
        generational: trimName(components.generational),
        credentials: trimName(components.credentials),
      };
      
      // Generate display name from canonicalized components
      const displayName = generateDisplayName(canonicalized);
      
      // Update the contact's name components
      const [contact] = await client
        .update(contacts)
        .set({
          title: canonicalized.title,
          given: canonicalized.given,
          middle: canonicalized.middle,
          family: canonicalized.family,
          generational: canonicalized.generational,
          credentials: canonicalized.credentials,
          displayName,
        })
        .where(eq(contacts.id, contactId))
        .returning();
      
      return contact || undefined;
    },

    async updateEmail(contactId: string, email: string | null): Promise<Contact | undefined> {
      const client = getClient();
      const validated = emailValidate.validateOrThrow({ email });
      
      const [contact] = await client
        .update(contacts)
        .set({ email: validated.email })
        .where(eq(contacts.id, contactId))
        .returning();
      
      await invalidateContactIdentityAccess();
      return contact || undefined;
    },

    async updateBirthDate(contactId: string, birthDate: string | null): Promise<Contact | undefined> {
      const client = getClient();
      const validated = birthDateValidate.validateOrThrow({ birthDate });

      const [existing] = await client
        .select({ birthDate: contacts.birthDate })
        .from(contacts)
        .where(eq(contacts.id, contactId));

      const [contact] = await client
        .update(contacts)
        .set({ birthDate: validated.birthDate })
        .where(eq(contacts.id, contactId))
        .returning();

      // Only a genuine birth-date change is eligibility-relevant (Ageout).
      if (contact && (existing?.birthDate ?? null) !== (contact.birthDate ?? null)) {
        emitContactEligibilitySaved(contactId, 'birthDate');
      }

      return contact || undefined;
    },

    async updateGender(contactId: string, gender: string | null, genderNota: string | null): Promise<Contact | undefined> {
      const client = getClient();
      // If clearing gender, clear all gender fields
      if (!gender) {
        const [contact] = await client
          .update(contacts)
          .set({ 
            gender: null,
            genderNota: null,
            genderCalc: null
          })
          .where(eq(contacts.id, contactId))
          .returning();
        
        return contact || undefined;
      }
      
      // Fetch the gender option to check if it's nota
      const [genderOption] = await client.select().from(optionsGender).where(eq(optionsGender.id, gender));
      if (!genderOption) {
        throw new Error("Invalid gender option");
      }
      
      // Calculate gender_calc based on whether it's nota or not
      let genderCalc: string;
      let finalGenderNota: string | null = null;
      
      if (genderOption.nota) {
        // For nota options, use the genderNota value
        const cleanGenderNota = genderNota?.trim() || "";
        if (!cleanGenderNota) {
          throw new Error("Gender specification is required for this option");
        }
        genderCalc = cleanGenderNota;
        finalGenderNota = cleanGenderNota;
      } else {
        // For regular options, use the option name
        genderCalc = genderOption.name;
      }
      
      // Update the contact's gender fields
      const [contact] = await client
        .update(contacts)
        .set({ 
          gender,
          genderNota: finalGenderNota,
          genderCalc
        })
        .where(eq(contacts.id, contactId))
        .returning();
      
      return contact || undefined;
    },

    async deleteContact(id: string): Promise<boolean> {
      return runInTransaction(async () => {
        const client = getClient();
        // A worker insert holds KEY SHARE on its contact. Lock the contact,
        // then every cascading worker and relation before the snapshots so
        // concurrent FK inserts cannot escape the survivor invalidations.
        await client.execute(sql`
          SELECT id FROM contacts WHERE id = ${id} FOR UPDATE
        `);
        const workerResult = await client.execute(sql`
          SELECT id FROM workers WHERE contact_id = ${id} FOR UPDATE
        `);
        const deletedWorkerIds = (workerResult.rows as Array<{ id: string }>).map((row) => row.id);
        const deletedWorkerSet = new Set(deletedWorkerIds);
        const affectedWorkers = new Set<string>();

        if (deletedWorkerIds.length && await tableExists("worker_relations")) {
          // Lock the relationship parents before inspecting their sourced WMBs:
          // a WMB insert's source_relation FK takes KEY SHARE on these rows.
          const relationsResult = await client.execute(sql`
            SELECT id, worker_1 AS "worker1", worker_2 AS "worker2"
            FROM worker_relations
            WHERE worker_1 IN (${sql.join(deletedWorkerIds.map((workerId) => sql`${workerId}`), sql`, `)})
               OR worker_2 IN (${sql.join(deletedWorkerIds.map((workerId) => sql`${workerId}`), sql`, `)})
            FOR UPDATE
          `);
          const relations = relationsResult.rows as Array<{
            id: string;
            worker1: string;
            worker2: string;
          }>;
          for (const relation of relations) {
            if (!deletedWorkerSet.has(relation.worker1)) affectedWorkers.add(relation.worker1);
            if (!deletedWorkerSet.has(relation.worker2)) affectedWorkers.add(relation.worker2);
          }
          const relationIds = relations.map((relation) => relation.id);
          if (relationIds.length) {
            const wmbResult = await client.execute(sql`
              SELECT worker_id AS "workerId", source_relation_id AS "sourceRelationId"
              FROM trust_wmb
              WHERE source_relation_id IN (${sql.join(relationIds.map((relationId) => sql`${relationId}`), sql`, `)})
            `);
            const wmbSources = wmbResult.rows as Array<{
              workerId: string;
              sourceRelationId: string | null;
            }>;
            for (const workerId of await affectedWorkerBenefitRoleHistoryWorkers(wmbSources)) {
              if (!deletedWorkerSet.has(workerId)) affectedWorkers.add(workerId);
            }
          }
        }

        const result = await client.delete(contacts).where(eq(contacts.id, id)).returning();
        if (result.length) {
          await deleteCoverageSpansForWorkers(deletedWorkerIds);
          await enqueueWorkerBenefitRoleHistoryInvalidations([...affectedWorkers]);
        }
        return result.length > 0;
      });
    },
  };
}

// Create Contacts Storage with all sub-namespaces
export function createContactsStorage(
  addressLoggingConfig?: StorageLoggingConfig<AddressStorage>,
  phoneNumberLoggingConfig?: StorageLoggingConfig<PhoneNumberStorage>
): ContactsStorage {
  const contactStorage = createContactStorage();
  
  // Create nested storage instances with optional logging
  const addressStorage = addressLoggingConfig 
    ? withStorageLogging(createAddressStorage(), addressLoggingConfig)
    : createAddressStorage();
    
  const phoneNumberStorage = phoneNumberLoggingConfig
    ? withStorageLogging(createPhoneNumberStorage(), phoneNumberLoggingConfig)
    : createPhoneNumberStorage();
  
  return {
    getContact: contactStorage.getContact,
    getContactByEmail: contactStorage.getContactByEmail,
    searchWithPrimaryContactInfo: contactStorage.searchWithPrimaryContactInfo,
    getExistingIds: contactStorage.getExistingIds,
    createContact: contactStorage.createContact,
    updateName: contactStorage.updateName,
    updateNameComponents: contactStorage.updateNameComponents,
    updateEmail: contactStorage.updateEmail,
    updateBirthDate: contactStorage.updateBirthDate,
    updateGender: contactStorage.updateGender,
    deleteContact: contactStorage.deleteContact,
    addresses: addressStorage,
    phoneNumbers: phoneNumberStorage
  };
}

/**
 * Helper function to format address for display in logs
 */
function formatAddressForLog(address: any): string {
  if (!address) return 'Unknown';
  
  const parts: string[] = [];
  
  // Add street address
  if (address.line1) {
    parts.push(address.line1);
  }
  if (address.line2) {
    parts.push(address.line2);
  }
  
  // Add city, state, postal code
  const cityStateZip: string[] = [];
  if (address.city) cityStateZip.push(address.city);
  if (address.state) cityStateZip.push(address.state);
  if (address.postalCode) cityStateZip.push(address.postalCode);
  
  if (cityStateZip.length > 0) {
    parts.push(cityStateZip.join(', '));
  }
  
  return parts.length > 0 ? parts.join(', ') : 'No address details';
}

/**
 * Logging configuration for address storage operations
 */
export const addressLoggingConfig: StorageLoggingConfig<AddressStorage> = {
  module: 'contacts.addresses',
  table: 'contact_postal',
  hostTable: 'contacts',
  methods: {
    createContactPostal: {
      enabled: true,
      getEntityId: (args) => args[0]?.contactId || 'new address',
      metadataEntityId: (_args, result) => result?.id,
      getHostEntityId: (args, result) => result?.contactId,
      after: async (args, result) => {
        return result;
      },
      getDescription: async (args, result) => {
        const address = result;
        return `Created address: ${formatAddressForLog(address)}`;
      }
    },
    // Contact and worker screens do not call `createContactPostal` — they
    // call this. An internal `this.` call does not pass through the wrapper,
    // so without an entry here an address created from those screens produced
    // no log entry and no provenance row: the record's history began the
    // first time somebody edited it, and nobody was named as its author.
    //
    // Each of the method's three outcomes is recorded as what it was. Only a
    // real insert is a creation — a created stamp on a matched address would
    // name whoever re-saved an address the contact already had as the person
    // who first entered it. A match the call changed (promoted to primary,
    // re-sourced, given coordinates) is a modification like any other, and a
    // match that wrote nothing is not an event at all.
    createOrMatchAddress: {
      enabled: true,
      shouldLog: (_args, result) => result?.isNew === true || result?.changed === true,
      metadataMode: (_args, result) => (result?.isNew ? 'created' : 'modified'),
      getEntityId: (args, result) => result?.address?.id || args[0],
      metadataEntityId: (_args, result) => result?.address?.id,
      getHostEntityId: (args, result) => result?.address?.contactId || args[0],
      after: async (_args, result) => {
        return result?.address;
      },
      getDescription: async (_args, result) => {
        const verb = result?.isNew ? 'Created' : 'Updated';
        return `${verb} address: ${formatAddressForLog(result?.address)}`;
      }
    },
    updateContactPostal: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: async (args, result, beforeState) => {
        return result?.contactId || beforeState?.contactId;
      },
      before: async (args, storage) => {
        return await storage.getContactPostal(args[0]);
      },
      after: async (args, result) => {
        return result;
      },
      getDescription: async (args, result, beforeState, afterState) => {
        const address = afterState || beforeState;
        const changes: string[] = [];
        
        if (beforeState && afterState) {
          if (beforeState.isPrimary !== afterState.isPrimary) {
            changes.push(afterState.isPrimary ? 'set as primary' : 'unset as primary');
          }
          if (beforeState.isActive !== afterState.isActive) {
            changes.push(afterState.isActive ? 'activated' : 'deactivated');
          }
        }
        
        if (changes.length > 0) {
          return `Updated address (${changes.join(', ')}): ${formatAddressForLog(address)}`;
        }
        return `Updated address: ${formatAddressForLog(address)}`;
      }
    },
    deleteContactPostal: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: async (args, result, beforeState) => {
        return beforeState?.contactId;
      },
      before: async (args, storage) => {
        return await storage.getContactPostal(args[0]);
      },
      getDescription: async (args, result, beforeState) => {
        return `Deleted address: ${formatAddressForLog(beforeState)}`;
      }
    },
    setAddressAsPrimary: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args) => args[1],
      before: async (args, storage) => {
        return await storage.getContactPostal(args[0]);
      },
      after: async (args, result) => {
        return result;
      },
      getDescription: async (args, result) => {
        return `Set address as primary: ${formatAddressForLog(result)}`;
      }
    },
    // Deliverability is a change to the address like any other, and it is the
    // one the replacement-primary choice above cares most about: it is what
    // takes an address out of the running. Both of these write the record, so
    // both belong in its history — and in its provenance, which is where that
    // choice now reads recency from.
    markUndeliverable: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args, result, beforeState) => {
        return result?.contactId || beforeState?.contactId;
      },
      before: async (args, storage) => {
        return await storage.getContactPostal(args[0]);
      },
      after: async (args, result) => {
        return result;
      },
      getDescription: async (args, result, beforeState) => {
        const address = result || beforeState;
        return `Marked address undeliverable: ${formatAddressForLog(address)}`;
      }
    },
    updateDeliverabilityStatus: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args, result, beforeState) => {
        return result?.contactId || beforeState?.contactId;
      },
      before: async (args, storage) => {
        return await storage.getContactPostal(args[0]);
      },
      after: async (args, result) => {
        return result;
      },
      getDescription: async (args, result, beforeState) => {
        const address = result || beforeState;
        const previous = beforeState?.deliverabilityStatus;
        const next = args[1];
        const change = previous && previous !== next ? `${previous} → ${next}` : next;
        return `Address deliverability ${change}: ${formatAddressForLog(address)}`;
      }
    }
  }
};

/**
 * Helper function to format phone number for display in logs
 */
function formatPhoneNumberForLog(phoneNumber: any): string {
  if (!phoneNumber) return 'Unknown';
  
  const parts: string[] = [];
  
  if (phoneNumber.phoneNumber) {
    parts.push(phoneNumber.phoneNumber);
  }
  
  if (phoneNumber.label) {
    parts.push(`(${phoneNumber.label})`);
  }
  
  return parts.length > 0 ? parts.join(' ') : 'No phone number details';
}

/**
 * Logging configuration for phone number storage operations
 */
export const phoneNumberLoggingConfig: StorageLoggingConfig<PhoneNumberStorage> = {
  module: 'contacts.phoneNumbers',
  table: 'contact_phone',
  hostTable: 'contacts',
  methods: {
    createPhoneNumber: {
      enabled: true,
      getEntityId: (args) => args[0]?.contactId || 'new phone number',
      metadataEntityId: (_args, result) => result?.id,
      getHostEntityId: (args, result) => result?.contactId,
      after: async (args, result) => {
        return result;
      },
      getDescription: async (args, result) => {
        return `Created phone number: ${formatPhoneNumberForLog(result)}`;
      }
    },
    updatePhoneNumber: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: async (args, result, beforeState) => {
        return result?.contactId || beforeState?.contactId;
      },
      before: async (args, storage) => {
        return await storage.getPhoneNumber(args[0]);
      },
      after: async (args, result) => {
        return result;
      },
      getDescription: async (args, result, beforeState, afterState) => {
        const phoneNumber = afterState || beforeState;
        const changes: string[] = [];
        
        if (beforeState && afterState) {
          if (beforeState.isPrimary !== afterState.isPrimary) {
            changes.push(afterState.isPrimary ? 'set as primary' : 'unset as primary');
          }
          if (beforeState.isActive !== afterState.isActive) {
            changes.push(afterState.isActive ? 'activated' : 'deactivated');
          }
        }
        
        if (changes.length > 0) {
          return `Updated phone number (${changes.join(', ')}): ${formatPhoneNumberForLog(phoneNumber)}`;
        }
        return `Updated phone number: ${formatPhoneNumberForLog(phoneNumber)}`;
      }
    },
    deletePhoneNumber: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: async (args, result, beforeState) => {
        return beforeState?.contactId;
      },
      before: async (args, storage) => {
        return await storage.getPhoneNumber(args[0]);
      },
      getDescription: async (args, result, beforeState) => {
        return `Deleted phone number: ${formatPhoneNumberForLog(beforeState)}`;
      }
    },
    setPhoneNumberAsPrimary: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args) => args[1],
      before: async (args, storage) => {
        return await storage.getPhoneNumber(args[0]);
      },
      after: async (args, result) => {
        return result;
      },
      getDescription: async (args, result) => {
        return `Set phone number as primary: ${formatPhoneNumberForLog(result)}`;
      }
    }
  }
};

export const contactLoggingConfig: StorageLoggingConfig<ContactStorage> = {
  module: 'contacts',
  table: 'contacts',
  methods: {
    createContact: {
      enabled: true,
      getEntityId: (args, result) => result?.id || 'new contact',
      getHostEntityId: (args, result) => result?.id,
      after: async (args, result) => {
        return result;
      },
      getDescription: async (args, result) => {
        return `Created contact: ${result?.displayName || result?.email || 'Unknown'}`;
      }
    },
    updateName: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args) => args[0],
      before: async (args, storage) => {
        return await storage.getContact(args[0]);
      },
      after: async (args, result) => {
        return result;
      },
      getDescription: async (args, result, beforeState) => {
        const oldName = beforeState?.displayName || 'Unknown';
        const newName = result?.displayName || args[1] || 'Unknown';
        return `Updated contact name: ${oldName} -> ${newName}`;
      }
    },
    updateNameComponents: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args) => args[0],
      before: async (args, storage) => {
        return await storage.getContact(args[0]);
      },
      after: async (args, result) => {
        return result;
      },
      getDescription: async (args, result, beforeState) => {
        const oldName = beforeState?.displayName || 'Unknown';
        const newName = result?.displayName || 'Unknown';
        return `Updated contact name components: ${oldName} -> ${newName}`;
      }
    },
    updateEmail: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args) => args[0],
      before: async (args, storage) => {
        return await storage.getContact(args[0]);
      },
      after: async (args, result) => {
        return result;
      },
      getDescription: async (args, result, beforeState) => {
        const oldEmail = beforeState?.email || 'none';
        const newEmail = result?.email || args[1] || 'none';
        return `Updated contact email: ${oldEmail} -> ${newEmail}`;
      }
    },
    updateBirthDate: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args) => args[0],
      before: async (args, storage) => {
        return await storage.getContact(args[0]);
      },
      after: async (args, result) => {
        return result;
      },
      getDescription: async (args, result) => {
        return `Updated contact birth date for: ${result?.displayName || 'Unknown'}`;
      }
    },
    updateGender: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args) => args[0],
      before: async (args, storage) => {
        return await storage.getContact(args[0]);
      },
      after: async (args, result) => {
        return result;
      },
      getDescription: async (args, result) => {
        return `Updated contact gender for: ${result?.displayName || 'Unknown'}`;
      }
    },
    deleteContact: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: async (args, result, beforeState) => beforeState?.id || args[0],
      before: async (args, storage) => {
        return await storage.getContact(args[0]);
      },
      getDescription: async (args, result, beforeState) => {
        return `Deleted contact: ${beforeState?.displayName || 'Unknown'}`;
      }
    }
  }
};
