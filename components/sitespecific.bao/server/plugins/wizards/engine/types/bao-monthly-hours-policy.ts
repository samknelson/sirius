import { AsyncLocalStorage } from "node:async_hooks";
import type { FeedField, ValidationError, ValidationResults } from "../../../../../../../server/plugins/wizards/engine/feed";
import { storage } from "../../../../../../../server/storage";
import { createUnifiedOptionsStorage } from "../../../../../../../server/storage/unified-options";

// Client policy copied from the former inherited implementation. This module
// moves with BAO; it deliberately imports no Legal implementation.
const options = createUnifiedOptionsStorage();
const normalize = (value: unknown) => String(value).toLowerCase().replace(/\s+/g, "");
type EmploymentStatus = { id: string; name: string; code: string; employed: boolean };
interface RunContext {
  employerId: string;
  mappings?: Array<{ sourceStatus: string; targetStatusId: string }>;
  employmentStatuses?: EmploymentStatus[];
  workStatuses?: Array<{ id: string; name: string }>;
  unmappedValues: Set<string>;
  unmappedOnlyRows: Set<number>;
}
const contexts = new AsyncLocalStorage<RunContext>();

export const monthlyHoursFields: FeedField[] = [
  { id: "ssn", name: "SSN", type: "string", required: true, description: "Social Security Number", format: "ssn", pattern: "^\\d{3}-\\d{2}-\\d{4}$", displayOrder: 1 },
  { id: "firstName", name: "First Name", type: "string", required: false, requiredForCreate: true, description: "Worker first name", maxLength: 100, displayOrder: 2 },
  { id: "middleName", name: "Middle Name", type: "string", required: false, description: "Worker middle name (optional)", maxLength: 100, displayOrder: 3 },
  { id: "lastName", name: "Last Name", type: "string", required: false, requiredForCreate: true, description: "Worker last name", maxLength: 100, displayOrder: 4 },
  { id: "dateOfBirth", name: "Date of Birth", type: "date", required: false, requiredForCreate: false, description: "Worker date of birth (optional)", format: "date", displayOrder: 5 },
  { id: "employmentStatus", name: "Employment Status", type: "string", required: true, description: "Current employment status", displayOrder: 6 },
  { id: "numberOfHours", name: "Number of Hours", type: "number", required: true, description: "Number of hours worked", displayOrder: 7 },
  { id: "jobTitle", name: "Job Title", type: "string", required: false, description: "Worker job title at this employer (optional)", maxLength: 255, displayOrder: 7.5 },
  { id: "email", name: "Email", type: "string", required: false, description: "Worker email address (optional)", format: "email", displayOrder: 8 },
  { id: "phoneNumber", name: "Phone Number", type: "string", required: false, description: "Worker phone number (optional)", displayOrder: 9 },
  { id: "gender", name: "Gender", type: "string", required: false, description: "Worker gender (optional)", displayOrder: 10 },
  { id: "addressLine1", name: "Address 1", type: "string", required: false, description: "Street address line 1 (required for new workers)", displayOrder: 11 },
  { id: "addressLine2", name: "Address 2", type: "string", required: false, description: "Street address line 2 (optional)", displayOrder: 12 },
  { id: "city", name: "City", type: "string", required: false, description: "City (required for new workers)", displayOrder: 13 },
  { id: "state", name: "State", type: "string", required: false, description: "State (required for new workers)", displayOrder: 14 },
  { id: "postalCode", name: "Postal Code", type: "string", required: false, description: "Postal/ZIP code (required for new workers)", displayOrder: 15 },
];

export const monthlyHoursPolicy = {
  run<T>(employerId: string, fn: () => Promise<T>): Promise<T> {
    return contexts.run({ employerId, unmappedValues: new Set(), unmappedOnlyRows: new Set() }, fn);
  },
  async employmentStatuses(): Promise<EmploymentStatus[]> {
    const context = contexts.getStore();
    if (context?.employmentStatuses) return context.employmentStatuses;
    const result = (await options.list("employment-status")).map(s => ({ id: s.id, name: s.name, code: s.code, employed: s.employed }));
    if (context) context.employmentStatuses = result;
    return result;
  },
  async mappings() {
    const context = contexts.getStore();
    if (!context) return [];
    if (context.mappings) return context.mappings;
    const result = await storage.wizardEmploymentStatusMappings.getByEmployer(context.employerId);
    context.mappings = result.map(m => ({ sourceStatus: m.sourceStatus, targetStatusId: m.targetStatusId }));
    return context.mappings;
  },
  async workStatuses() {
    const context = contexts.getStore();
    if (context?.workStatuses) return context.workStatuses;
    const result = (await options.list("worker-ws")).map(s => ({ id: s.id, name: s.name }));
    if (context) context.workStatuses = result;
    return result;
  },
  async resolveStatus(value: unknown): Promise<EmploymentStatus | undefined> {
    const statuses = await this.employmentStatuses();
    const direct = statuses.find(s => s.id === value);
    if (direct) return direct;
    const named = statuses.find(s => normalize(s.name) === normalize(value) || (s.code && normalize(s.code) === normalize(value)));
    if (named) return named;
    const mapping = (await this.mappings()).find(m => normalize(m.sourceStatus) === normalize(value));
    return mapping ? statuses.find(s => s.id === mapping.targetStatusId) : undefined;
  },
  async validateStatus(row: Record<string, any>, rowIndex: number, errors: ValidationError[], statuses: EmploymentStatus[]): Promise<void> {
    if (row.employmentStatus === undefined || row.employmentStatus === null || row.employmentStatus === "") return;
    const matching = statuses.find(s => normalize(s.name) === normalize(row.employmentStatus) || (s.code && normalize(s.code) === normalize(row.employmentStatus)));
    if (matching) {
      row.employmentStatus = matching.name;
      return;
    }
    const mapping = (await this.mappings()).find(m => normalize(m.sourceStatus) === normalize(row.employmentStatus));
    if (mapping) {
      const target = statuses.find(s => s.id === mapping.targetStatusId);
      if (target) row.employmentStatus = target.name;
      else errors.push({ rowIndex, field: "employmentStatus", message: "Mapped employment status target no longer exists", value: row.employmentStatus });
    } else {
      contexts.getStore()?.unmappedValues.add(String(row.employmentStatus));
      errors.push({ rowIndex, field: "employmentStatus", message: "unmapped_employment_status", value: row.employmentStatus });
    }
  },
  classifyUnmappedRow(rowIndex: number, errors: ValidationError[]): void {
    const context = contexts.getStore();
    if (!context) return;
    if (errors.some(e => e.message === "unmapped_employment_status") && !errors.some(e => e.message !== "unmapped_employment_status")) context.unmappedOnlyRows.add(rowIndex);
    else context.unmappedOnlyRows.delete(rowIndex);
  },
  finalizeValidation(results: ValidationResults): void {
    const context = contexts.getStore();
    if (!context?.unmappedValues.size) return;
    results.unmappedStatuses = [...context.unmappedValues];
    results.errors = results.errors.filter(e => !(e.field === "employmentStatus" && e.message === "unmapped_employment_status"));
    results.invalidRows -= context.unmappedOnlyRows.size;
    results.validRows += context.unmappedOnlyRows.size;
    for (const key of Object.keys(results.errorSummary)) {
      if (key.includes("unmapped_employment_status")) delete results.errorSummary[key];
    }
  },
  async syncWorkStatus(workerId: string, employmentStatus: EmploymentStatus, year: number, month: number): Promise<void> {
    const worker = await storage.workers.getWorker(workerId);
    if (!worker) return;
    const workStatuses = await this.workStatuses();
    let currentName: string | null = null;
    if (worker.denormWsId) {
      currentName = workStatuses.find(s => s.id === worker.denormWsId)?.name ??
        (await options.get("worker-ws", worker.denormWsId))?.name ?? null;
    }
    if (currentName && normalize(currentName).includes("deceased")) return;
    const target = workStatuses.find(s => normalize(s.name) === normalize(employmentStatus.name));
    if (!target) return;
    if (!normalize(employmentStatus.name).includes("deceased") && !employmentStatus.employed) {
      const employment = await storage.workerHours.getWorkerHoursCurrent(workerId);
      if (employment.some(r => r.employmentStatus?.employed === true)) return;
    }
    const lastDay = new Date(year, month, 0).getDate();
    await storage.workerWsh.createWorkerWsh({
      workerId, wsId: target.id,
      date: `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`,
      data: { source: "hours_upload" },
    });
  },
  async processContact(workerId: string, row: Record<string, any>): Promise<void> {
    const worker = await storage.workers.getWorker(workerId);
    if (!worker) throw new Error(`Worker not found: ${workerId}`);
    const contactId = worker.contactId;
    const email = row.email?.toString().trim();
    if (email) await storage.workers.updateWorkerContactEmail(workerId, email);
    const gender = row.gender?.toString().trim();
    if (gender) {
      const match = (await options.list("gender")).find((s: { id: string; name: string; code: string }) =>
        normalize(s.name) === normalize(gender) || (s.code && normalize(s.code) === normalize(gender)));
      if (match) await storage.workers.updateWorkerContactGender(workerId, match.id, null);
    }
    const phoneNumber = row.phoneNumber?.toString().trim();
    if (phoneNumber) {
      const phones = await storage.contacts.phoneNumbers.getPhoneNumbersByContact(contactId);
      if (phones.length) {
        await storage.contacts.phoneNumbers.updatePhoneNumber((phones.find(p => p.isPrimary) || phones[0]).id, { phoneNumber });
      } else {
        await storage.contacts.phoneNumbers.createPhoneNumber({ contactId, phoneNumber, isPrimary: true });
      }
    }
    const street = row.addressLine1?.toString().trim();
    const city = row.city?.toString().trim();
    const state = row.state?.toString().trim();
    const postalCode = row.postalCode?.toString().trim();
    if (!street || !city || !state || !postalCode) return;
    const incoming = { street, city, state, postalCode, country: "US" };
    const addresses = await storage.contacts.addresses.getContactPostalByContact(contactId);
    const norm = (s: string | null | undefined) => (s ?? "").trim().toUpperCase();
    const present = addresses.some(a => a.isActive && norm(a.street) === norm(street) &&
      norm(a.city) === norm(city) && norm(a.state) === norm(state) &&
      norm(a.postalCode) === norm(postalCode) && norm(a.country) === norm(incoming.country));
    if (present) return;
    const primary = addresses.find(a => a.isPrimary && a.isActive);
    await storage.contacts.addresses.createContactPostal({
      contactId, ...incoming, source: "employer_feed",
      isPrimary: !primary || primary.source !== "worker_self",
    });
  },
};
