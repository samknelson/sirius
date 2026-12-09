import { defineStorage } from "../../../../server/storage/registry";
import { createNoopValidator } from '../../../../server/storage/utils/validation';
import { getClient } from '../../../../server/storage/transaction-context';
import { workerStewardAssignments, employers, bargainingUnits, workers, contacts, type WorkerStewardAssignment, type InsertWorkerStewardAssignment } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { type StorageLoggingConfig } from "../../../../server/storage/middleware/logging";
import {
  cachedRead,
  invalidatingWrite,
  uncachedRead,
  type StorageReadCacheConfig,
} from "../../../../server/storage/middleware/read-cache";
import { eventBus } from "../../../../server/services/event-bus";
import { STEWARD_ASSIGNMENT_SAVED } from "../events";

/**
 * Stub validator - add validation logic here when needed
 */
export const validate = createNoopValidator();

export interface WorkerStewardAssignmentWithDetails extends WorkerStewardAssignment {
  employer?: { id: string; name: string };
  bargainingUnit?: { id: string; name: string };
}

export interface StewardByEmployerDetails {
  id: string;
  workerId: string;
  employerId: string;
  bargainingUnitId: string;
  worker: {
    id: string;
    contactId: string;
  };
  bargainingUnit: {
    id: string;
    name: string;
  };
  contact: {
    id: string;
    displayName: string;
    email: string | null;
    primaryPhoneNumber: string | null;
  };
}

export interface StewardAssignmentListItem extends WorkerStewardAssignment {
  employer?: { id: string; name: string };
  bargainingUnit?: { id: string; name: string };
  worker?: { id: string; displayName: string };
}

export interface WorkerStewardAssignmentStorage {
  getAssignmentsByWorkerId(workerId: string): Promise<WorkerStewardAssignmentWithDetails[]>;
  getAssignmentsByEmployerId(employerId: string): Promise<WorkerStewardAssignment[]>;
  getAssignmentById(id: string): Promise<WorkerStewardAssignment | undefined>;
  getAllAssignments(): Promise<StewardAssignmentListItem[]>;
  createAssignment(data: InsertWorkerStewardAssignment): Promise<WorkerStewardAssignment>;
  updateAssignment(id: string, data: Partial<InsertWorkerStewardAssignment>): Promise<WorkerStewardAssignment | undefined>;
  deleteAssignment(id: string): Promise<boolean>;
  findExistingAssignment(workerId: string, employerId: string, bargainingUnitId: string): Promise<WorkerStewardAssignment | undefined>;
  isWorkerSteward(workerId: string): Promise<boolean>;
}

export function createWorkerStewardAssignmentStorage(): WorkerStewardAssignmentStorage {
  const storage: WorkerStewardAssignmentStorage = {
    async getAssignmentsByWorkerId(workerId: string): Promise<WorkerStewardAssignmentWithDetails[]> {
      const client = getClient();
      const assignments = await client
        .select({
          assignment: workerStewardAssignments,
          employer: {
            id: employers.id,
            name: employers.name,
          },
          bargainingUnit: {
            id: bargainingUnits.id,
            name: bargainingUnits.name,
          },
        })
        .from(workerStewardAssignments)
        .leftJoin(employers, eq(workerStewardAssignments.employerId, employers.id))
        .leftJoin(bargainingUnits, eq(workerStewardAssignments.bargainingUnitId, bargainingUnits.id))
        .where(eq(workerStewardAssignments.workerId, workerId));

      return assignments.map(row => ({
        ...row.assignment,
        employer: row.employer || undefined,
        bargainingUnit: row.bargainingUnit || undefined,
      }));
    },

    async getAssignmentsByEmployerId(employerId: string): Promise<WorkerStewardAssignment[]> {
      const client = getClient();
      return await client
        .select()
        .from(workerStewardAssignments)
        .where(eq(workerStewardAssignments.employerId, employerId));
    },

    async getAssignmentById(id: string): Promise<WorkerStewardAssignment | undefined> {
      const client = getClient();
      const [assignment] = await client
        .select()
        .from(workerStewardAssignments)
        .where(eq(workerStewardAssignments.id, id));
      return assignment || undefined;
    },

    async getAllAssignments(): Promise<StewardAssignmentListItem[]> {
      const client = getClient();
      const assignments = await client
        .select({
          assignment: workerStewardAssignments,
          employer: {
            id: employers.id,
            name: employers.name,
          },
          bargainingUnit: {
            id: bargainingUnits.id,
            name: bargainingUnits.name,
          },
          worker: {
            id: workers.id,
          },
          contact: {
            displayName: contacts.displayName,
          },
        })
        .from(workerStewardAssignments)
        .leftJoin(employers, eq(workerStewardAssignments.employerId, employers.id))
        .leftJoin(bargainingUnits, eq(workerStewardAssignments.bargainingUnitId, bargainingUnits.id))
        .leftJoin(workers, eq(workerStewardAssignments.workerId, workers.id))
        .leftJoin(contacts, eq(workers.contactId, contacts.id));

      return assignments.map(row => ({
        ...row.assignment,
        employer: row.employer || undefined,
        bargainingUnit: row.bargainingUnit || undefined,
        worker: row.worker && row.contact ? {
          id: row.worker.id,
          displayName: row.contact.displayName,
        } : undefined,
      }));
    },

    async createAssignment(data: InsertWorkerStewardAssignment): Promise<WorkerStewardAssignment> {
      validate.validateOrThrow(data);
      const client = getClient();
      const [assignment] = await client
        .insert(workerStewardAssignments)
        .values(data)
        .returning();

      eventBus.emit(STEWARD_ASSIGNMENT_SAVED, {
        assignmentId: assignment.id,
        workerId: assignment.workerId,
        employerId: assignment.employerId,
        bargainingUnitId: assignment.bargainingUnitId,
        operation: "created",
      });

      return assignment;
    },

    async updateAssignment(id: string, data: Partial<InsertWorkerStewardAssignment>): Promise<WorkerStewardAssignment | undefined> {
      validate.validateOrThrow(id);
      const client = getClient();
      const [updated] = await client
        .update(workerStewardAssignments)
        .set(data)
        .where(eq(workerStewardAssignments.id, id))
        .returning();

      if (updated) {
        eventBus.emit(STEWARD_ASSIGNMENT_SAVED, {
          assignmentId: updated.id,
          workerId: updated.workerId,
          employerId: updated.employerId,
          bargainingUnitId: updated.bargainingUnitId,
          operation: "updated",
        });
      }

      return updated || undefined;
    },

    async deleteAssignment(id: string): Promise<boolean> {
      const client = getClient();
      // Capture the row before deleting so the emitted event still carries the
      // worker/employer/bargaining-unit ids notifiers need to resolve recipients.
      const [existing] = await client
        .select()
        .from(workerStewardAssignments)
        .where(eq(workerStewardAssignments.id, id));
      const result = await client
        .delete(workerStewardAssignments)
        .where(eq(workerStewardAssignments.id, id))
        .returning();
      const deleted = result.length > 0;

      if (deleted && existing) {
        eventBus.emit(STEWARD_ASSIGNMENT_SAVED, {
          assignmentId: existing.id,
          workerId: existing.workerId,
          employerId: existing.employerId,
          bargainingUnitId: existing.bargainingUnitId,
          operation: "deleted",
        });
      }

      return deleted;
    },

    async findExistingAssignment(workerId: string, employerId: string, bargainingUnitId: string): Promise<WorkerStewardAssignment | undefined> {
      const client = getClient();
      const [assignment] = await client
        .select()
        .from(workerStewardAssignments)
        .where(and(
          eq(workerStewardAssignments.workerId, workerId),
          eq(workerStewardAssignments.employerId, employerId),
          eq(workerStewardAssignments.bargainingUnitId, bargainingUnitId)
        ));
      return assignment || undefined;
    },

    async isWorkerSteward(workerId: string): Promise<boolean> {
      const client = getClient();
      const [assignment] = await client
        .select({ id: workerStewardAssignments.id })
        .from(workerStewardAssignments)
        .where(eq(workerStewardAssignments.workerId, workerId))
        .limit(1);
      return !!assignment;
    },
  };

  return storage;
}

interface StewardAssemblyDependencies {
  workers: { getWorker(id: string): Promise<{ id: string; contactId: string } | undefined> };
  contacts: {
    getContact(id: string): Promise<{ id: string; displayName: string; email: string | null } | undefined>;
    phoneNumbers: {
      getPhoneNumbersByContact(contactId: string): Promise<{ phoneNumber: string; isPrimary: boolean }[]>;
    };
  };
  bargainingUnits: { getBargainingUnitById(id: string): Promise<{ id: string; name: string } | undefined> };
  workerStewardAssignments: { getAssignmentsByEmployerId(employerId: string): Promise<WorkerStewardAssignment[]> };
}

export interface WorkerRepresentativeDetails {
  id: string;
  workerId: string;
  employerId: string;
  bargainingUnitId: string;
  employer: {
    id: string;
    name: string;
  };
  bargainingUnit: {
    id: string;
    name: string;
  };
  steward: {
    id: string;
    contactId: string;
    displayName: string;
    email: string | null;
    primaryPhoneNumber: string | null;
  };
  matchesWorkerBargainingUnit: boolean;
}

interface RepresentativeAssemblyDependencies {
  workers: { getWorker(id: string): Promise<{ id: string; contactId: string; bargainingUnitId: string | null } | undefined> };
  contacts: {
    getContact(id: string): Promise<{ id: string; displayName: string; email: string | null } | undefined>;
    phoneNumbers: {
      getPhoneNumbersByContact(contactId: string): Promise<{ phoneNumber: string; isPrimary: boolean }[]>;
    };
  };
  employers: { getEmployer(id: string): Promise<{ id: string; name: string } | undefined> };
  bargainingUnits: { getBargainingUnitById(id: string): Promise<{ id: string; name: string } | undefined> };
  workerHours: { getWorkerHoursCurrent(workerId: string): Promise<{ employerId: string; employmentStatus: { employed: boolean } }[]> };
  workerStewardAssignments: { getAssignmentsByEmployerId(employerId: string): Promise<WorkerStewardAssignment[]> };
}

export async function assembleWorkerRepresentatives(
  storage: RepresentativeAssemblyDependencies,
  workerId: string
): Promise<WorkerRepresentativeDetails[]> {
  const worker = await storage.workers.getWorker(workerId);
  if (!worker) {
    return [];
  }

  const currentEmployment = await storage.workerHours.getWorkerHoursCurrent(workerId);
  const activeEmployerIds = currentEmployment
    .filter(e => e.employmentStatus?.employed)
    .map(e => e.employerId);

  if (activeEmployerIds.length === 0) {
    return [];
  }

  const assignmentsByEmployer = await Promise.all(
    activeEmployerIds.map(employerId => storage.workerStewardAssignments.getAssignmentsByEmployerId(employerId))
  );

  const allAssignments = assignmentsByEmployer.flat();
  if (allAssignments.length === 0) {
    return [];
  }

  const stewardWorkerIds = [...new Set(allAssignments.map(a => a.workerId))];
  const employerIds = [...new Set(allAssignments.map(a => a.employerId))];
  const bargainingUnitIds = [...new Set(allAssignments.map(a => a.bargainingUnitId))];

  const [stewardWorkersData, employersData, bargainingUnitsData] = await Promise.all([
    Promise.all(stewardWorkerIds.map(id => storage.workers.getWorker(id))),
    Promise.all(employerIds.map(id => storage.employers.getEmployer(id))),
    Promise.all(bargainingUnitIds.map(id => storage.bargainingUnits.getBargainingUnitById(id))),
  ]);

  const stewardWorkerMap = new Map(stewardWorkersData.filter(Boolean).map(w => [w!.id, w!]));
  const employerMap = new Map(employersData.filter(Boolean).map(e => [e!.id, e!]));
  const bargainingUnitMap = new Map(bargainingUnitsData.filter(Boolean).map(bu => [bu!.id, bu!]));

  const contactIds = [...new Set([...stewardWorkerMap.values()].map(w => w.contactId))];
  
  const [contactsData, phoneNumbersData] = await Promise.all([
    Promise.all(contactIds.map(id => storage.contacts.getContact(id))),
    Promise.all(contactIds.map(id => storage.contacts.phoneNumbers.getPhoneNumbersByContact(id))),
  ]);

  const contactMap = new Map(contactsData.filter(Boolean).map(c => [c!.id, c!]));
  const phoneNumberMap = new Map(contactIds.map((id, idx) => {
    const phones = phoneNumbersData[idx];
    const primary = phones.find(p => p.isPrimary);
    return [id, primary?.phoneNumber || null];
  }));

  const results: WorkerRepresentativeDetails[] = [];

  for (const assignment of allAssignments) {
    const stewardWorker = stewardWorkerMap.get(assignment.workerId);
    if (!stewardWorker) {
      console.warn(`[worker-representatives] Steward assignment ${assignment.id} references missing worker ${assignment.workerId}, skipping`);
      continue;
    }

    const contact = contactMap.get(stewardWorker.contactId);
    if (!contact) {
      console.warn(`[worker-representatives] Steward worker ${stewardWorker.id} references missing contact ${stewardWorker.contactId}, skipping`);
      continue;
    }

    const employer = employerMap.get(assignment.employerId);
    if (!employer) {
      console.warn(`[worker-representatives] Assignment ${assignment.id} references missing employer ${assignment.employerId}, skipping`);
      continue;
    }

    const bargainingUnit = bargainingUnitMap.get(assignment.bargainingUnitId);
    const primaryPhoneNumber = phoneNumberMap.get(stewardWorker.contactId) || null;

    results.push({
      id: assignment.id,
      workerId: assignment.workerId,
      employerId: assignment.employerId,
      bargainingUnitId: assignment.bargainingUnitId,
      employer: { id: employer.id, name: employer.name },
      bargainingUnit: bargainingUnit 
        ? { id: bargainingUnit.id, name: bargainingUnit.name }
        : { id: assignment.bargainingUnitId, name: "Unknown" },
      steward: {
        id: stewardWorker.id,
        contactId: stewardWorker.contactId,
        displayName: contact.displayName,
        email: contact.email,
        primaryPhoneNumber,
      },
      matchesWorkerBargainingUnit: worker.bargainingUnitId === assignment.bargainingUnitId,
    });
  }

  return results;
}

export async function assembleEmployerStewardDetails(
  storage: StewardAssemblyDependencies,
  employerId: string
): Promise<StewardByEmployerDetails[]> {
  const assignments = await storage.workerStewardAssignments.getAssignmentsByEmployerId(employerId);
  
  if (assignments.length === 0) {
    return [];
  }

  const workerIds = [...new Set(assignments.map(a => a.workerId))];
  const bargainingUnitIds = [...new Set(assignments.map(a => a.bargainingUnitId))];

  const [workersData, bargainingUnitsData] = await Promise.all([
    Promise.all(workerIds.map(id => storage.workers.getWorker(id))),
    Promise.all(bargainingUnitIds.map(id => storage.bargainingUnits.getBargainingUnitById(id))),
  ]);

  const workerMap = new Map(workersData.filter(Boolean).map(w => [w!.id, w!]));
  const bargainingUnitMap = new Map(bargainingUnitsData.filter(Boolean).map(bu => [bu!.id, bu!]));

  const contactIds = [...new Set([...workerMap.values()].map(w => w.contactId))];
  
  const [contactsData, phoneNumbersData] = await Promise.all([
    Promise.all(contactIds.map(id => storage.contacts.getContact(id))),
    Promise.all(contactIds.map(id => storage.contacts.phoneNumbers.getPhoneNumbersByContact(id))),
  ]);

  const contactMap = new Map(contactsData.filter(Boolean).map(c => [c!.id, c!]));
  const phoneNumberMap = new Map(contactIds.map((id, idx) => {
    const phones = phoneNumbersData[idx];
    const primary = phones.find(p => p.isPrimary);
    return [id, primary?.phoneNumber || null];
  }));

  const results: StewardByEmployerDetails[] = [];

  for (const assignment of assignments) {
    const worker = workerMap.get(assignment.workerId);
    if (!worker) {
      console.warn(`[worker-steward-assignments] Steward assignment ${assignment.id} references missing worker ${assignment.workerId}, skipping`);
      continue;
    }

    const contact = contactMap.get(worker.contactId);
    if (!contact) {
      console.warn(`[worker-steward-assignments] Worker ${worker.id} references missing contact ${worker.contactId}, skipping steward assignment ${assignment.id}`);
      continue;
    }

    const bargainingUnit = bargainingUnitMap.get(assignment.bargainingUnitId);
    const primaryPhoneNumber = phoneNumberMap.get(worker.contactId) || null;

    results.push({
      id: assignment.id,
      workerId: assignment.workerId,
      employerId: assignment.employerId,
      bargainingUnitId: assignment.bargainingUnitId,
      worker: { id: worker.id, contactId: worker.contactId },
      bargainingUnit: bargainingUnit 
        ? { id: bargainingUnit.id, name: bargainingUnit.name } 
        : { id: assignment.bargainingUnitId, name: "Unknown" },
      contact: { 
        id: contact.id, 
        displayName: contact.displayName, 
        email: contact.email, 
        primaryPhoneNumber 
      },
    });
  }

  return results;
}

async function getAssignmentDetails(assignmentId: string) {
  const client = getClient();
  const [assignment] = await client
    .select({
      assignment: workerStewardAssignments,
      employer: { id: employers.id, name: employers.name },
      bargainingUnit: { id: bargainingUnits.id, name: bargainingUnits.name },
      contact: { displayName: contacts.displayName },
    })
    .from(workerStewardAssignments)
    .leftJoin(employers, eq(workerStewardAssignments.employerId, employers.id))
    .leftJoin(bargainingUnits, eq(workerStewardAssignments.bargainingUnitId, bargainingUnits.id))
    .leftJoin(workers, eq(workerStewardAssignments.workerId, workers.id))
    .leftJoin(contacts, eq(workers.contactId, contacts.id))
    .where(eq(workerStewardAssignments.id, assignmentId));
  
  return assignment || null;
}

export const workerStewardAssignmentReadCacheConfig: StorageReadCacheConfig<WorkerStewardAssignmentStorage> = {
  module: "workerStewardAssignments",
  methods: {
    getAssignmentsByEmployerId: cachedRead(),
    getAssignmentById: cachedRead(),
    findExistingAssignment: cachedRead(),
    isWorkerSteward: cachedRead(),

    // Multi-table joined views also read employers, bargaining units, workers, and contacts.
    getAssignmentsByWorkerId: uncachedRead(),
    getAllAssignments: uncachedRead(),

    createAssignment: invalidatingWrite([
      { read: "getAssignmentsByEmployerId", key: args => args[0]?.employerId },
      { read: "isWorkerSteward", key: args => args[0]?.workerId },
      { read: "findExistingAssignment" },
    ]),
    updateAssignment: invalidatingWrite([
      { read: "getAssignmentById", key: args => args[0] },
      { read: "getAssignmentsByEmployerId" },
      { read: "isWorkerSteward" },
      { read: "findExistingAssignment" },
    ]),
    deleteAssignment: invalidatingWrite([
      { read: "getAssignmentById", key: args => args[0] },
      { read: "getAssignmentsByEmployerId" },
      { read: "isWorkerSteward" },
      { read: "findExistingAssignment" },
    ]),
  },
};

export const workerStewardAssignmentLoggingConfig: StorageLoggingConfig<WorkerStewardAssignmentStorage> = {
  module: 'worker-steward-assignments',
  table: 'worker_steward_assignments',
  hostTable: 'workers',
  methods: {
    createAssignment: {
      enabled: true,
      getEntityId: (args, result) => result?.id || 'new steward assignment',
      getHostEntityId: (args) => args[0]?.workerId,
      getDescription: async (args, result, beforeState, afterState) => {
        const employerName = afterState?.employer?.name || 'Unknown Employer';
        const bargainingUnitName = afterState?.bargainingUnit?.name || 'Unknown BU';
        const stewardName = afterState?.contact?.displayName || 'Unknown Steward';
        return `Added steward assignment: ${stewardName} for ${employerName} / ${bargainingUnitName}`;
      },
      after: async (args, result) => {
        if (!result) return null;
        const details = await getAssignmentDetails(result.id);
        return {
          assignment: result,
          employer: details?.employer,
          bargainingUnit: details?.bargainingUnit,
          contact: details?.contact,
          metadata: {
            assignmentId: result.id,
            workerId: result.workerId,
            employerId: result.employerId,
            bargainingUnitId: result.bargainingUnitId,
          }
        };
      }
    },
    updateAssignment: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: async (args, result, beforeState) => {
        return beforeState?.assignment?.workerId || result?.workerId;
      },
      getDescription: async (args, result, beforeState, afterState) => {
        const employerName = afterState?.employer?.name || beforeState?.employer?.name || 'Unknown Employer';
        const bargainingUnitName = afterState?.bargainingUnit?.name || beforeState?.bargainingUnit?.name || 'Unknown BU';
        const stewardName = afterState?.contact?.displayName || beforeState?.contact?.displayName || 'Unknown Steward';
        return `Updated steward assignment: ${stewardName} for ${employerName} / ${bargainingUnitName}`;
      },
      before: async (args) => {
        const details = await getAssignmentDetails(args[0]);
        if (!details) return null;
        return {
          assignment: details.assignment,
          employer: details.employer,
          bargainingUnit: details.bargainingUnit,
          contact: details.contact,
        };
      },
      after: async (args, result) => {
        if (!result) return null;
        const details = await getAssignmentDetails(result.id);
        return {
          assignment: result,
          employer: details?.employer,
          bargainingUnit: details?.bargainingUnit,
          contact: details?.contact,
          metadata: {
            assignmentId: result.id,
            workerId: result.workerId,
            employerId: result.employerId,
            bargainingUnitId: result.bargainingUnitId,
          }
        };
      }
    },
    deleteAssignment: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: async (args, result, beforeState) => {
        return beforeState?.assignment?.workerId;
      },
      getDescription: async (args, result, beforeState) => {
        const employerName = beforeState?.employer?.name || 'Unknown Employer';
        const bargainingUnitName = beforeState?.bargainingUnit?.name || 'Unknown BU';
        const stewardName = beforeState?.contact?.displayName || 'Unknown Steward';
        return `Removed steward assignment: ${stewardName} from ${employerName} / ${bargainingUnitName}`;
      },
      before: async (args) => {
        const details = await getAssignmentDetails(args[0]);
        if (!details) return null;
        return {
          assignment: details.assignment,
          employer: details.employer,
          bargainingUnit: details.bargainingUnit,
          contact: details.contact,
        };
      },
      after: async (args, result, storage, beforeState) => {
        return {
          deleted: result,
          assignment: beforeState?.assignment,
          metadata: {
            assignmentId: args[0],
            workerId: beforeState?.assignment?.workerId,
            employerId: beforeState?.assignment?.employerId,
            bargainingUnitId: beforeState?.assignment?.bargainingUnitId,
          }
        };
      }
    },
  },
};

export const workerStewardAssignmentStorage = defineStorage({
  name: "workerStewardAssignments",
  readCache: workerStewardAssignmentReadCacheConfig,
  logging: workerStewardAssignmentLoggingConfig,
  build: () => createWorkerStewardAssignmentStorage(),
});
