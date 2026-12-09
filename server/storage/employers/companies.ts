import { getClient } from '../transaction-context';
import { companies, type Company, type InsertCompany, employerCompanies, type EmployerCompany, type InsertEmployerCompany } from "@shared/schema/employer/company-schema";
import { employers } from "@shared/schema";
import { eq, inArray } from "drizzle-orm";
import { defineLoggingConfig, type StorageLoggingConfig } from "../middleware/logging";
import { defineStorage, getStorage } from "../registry";

export interface CompanyStorage {
  getAll(): Promise<Company[]>;
  get(id: string): Promise<Company | undefined>;
  create(company: InsertCompany): Promise<Company>;
  update(id: string, company: Partial<InsertCompany>): Promise<Company | undefined>;
  delete(id: string): Promise<boolean>;
}

export interface EmployerCompanyStorage {
  get(id: string): Promise<EmployerCompany | undefined>;
  getByCompanyId(companyId: string): Promise<EmployerCompany[]>;
  getByEmployerId(employerId: string): Promise<EmployerCompany | undefined>;
  getAllWithCompanyName(): Promise<Map<string, { companyId: string; companyName: string }>>;
  getByEmployerIdsWithCompanyName(employerIds: string[]): Promise<Map<string, { companyId: string; companyName: string }>>;
  getEmployersByCompanyId(companyId: string): Promise<{ id: string; name: string }[]>;
  create(ec: InsertEmployerCompany): Promise<EmployerCompany>;
  delete(id: string): Promise<boolean>;
}

export function createCompanyStorage(): CompanyStorage {
  return {
    async getAll(): Promise<Company[]> {
      const client = getClient();
      return await client.select().from(companies).orderBy(companies.name);
    },

    async get(id: string): Promise<Company | undefined> {
      const client = getClient();
      const [company] = await client.select().from(companies).where(eq(companies.id, id));
      return company || undefined;
    },

    async create(company: InsertCompany): Promise<Company> {
      const client = getClient();
      const [created] = await client.insert(companies).values(company).returning();
      return created;
    },

    async update(id: string, company: Partial<InsertCompany>): Promise<Company | undefined> {
      const client = getClient();
      const [updated] = await client.update(companies).set(company).where(eq(companies.id, id)).returning();
      return updated || undefined;
    },

    async delete(id: string): Promise<boolean> {
      const client = getClient();
      const result = await client.delete(companies).where(eq(companies.id, id)).returning();
      return result.length > 0;
    },
  };
}

export function createEmployerCompanyStorageImpl(): EmployerCompanyStorage {
  return {
    async get(id: string): Promise<EmployerCompany | undefined> {
      const client = getClient();
      const [ec] = await client.select().from(employerCompanies).where(eq(employerCompanies.id, id));
      return ec || undefined;
    },

    async getByCompanyId(companyId: string): Promise<EmployerCompany[]> {
      const client = getClient();
      return await client.select().from(employerCompanies).where(eq(employerCompanies.companyId, companyId));
    },

    async getByEmployerId(employerId: string): Promise<EmployerCompany | undefined> {
      const client = getClient();
      const [ec] = await client.select().from(employerCompanies).where(eq(employerCompanies.employerId, employerId));
      return ec || undefined;
    },

    async getAllWithCompanyName(): Promise<Map<string, { companyId: string; companyName: string }>> {
      const client = getClient();
      const rows = await client
        .select({
          employerId: employerCompanies.employerId,
          companyId: employerCompanies.companyId,
          companyName: companies.name,
        })
        .from(employerCompanies)
        .innerJoin(companies, eq(employerCompanies.companyId, companies.id));
      const map = new Map<string, { companyId: string; companyName: string }>();
      for (const row of rows) {
        map.set(row.employerId, { companyId: row.companyId, companyName: row.companyName });
      }
      return map;
    },

    async getByEmployerIdsWithCompanyName(employerIds: string[]): Promise<Map<string, { companyId: string; companyName: string }>> {
      const map = new Map<string, { companyId: string; companyName: string }>();
      if (employerIds.length === 0) return map;
      const client = getClient();
      const rows = await client
        .select({
          employerId: employerCompanies.employerId,
          companyId: employerCompanies.companyId,
          companyName: companies.name,
        })
        .from(employerCompanies)
        .innerJoin(companies, eq(employerCompanies.companyId, companies.id))
        .where(inArray(employerCompanies.employerId, employerIds));
      for (const row of rows) {
        map.set(row.employerId, { companyId: row.companyId, companyName: row.companyName });
      }
      return map;
    },

    async getEmployersByCompanyId(companyId: string): Promise<{ id: string; name: string }[]> {
      const client = getClient();
      const rows = await client
        .select({
          id: employers.id,
          name: employers.name,
        })
        .from(employerCompanies)
        .innerJoin(employers, eq(employerCompanies.employerId, employers.id))
        .where(eq(employerCompanies.companyId, companyId));
      return rows;
    },

    async create(ec: InsertEmployerCompany): Promise<EmployerCompany> {
      const client = getClient();
      const [created] = await client.insert(employerCompanies).values(ec).returning();
      return created;
    },

    async delete(id: string): Promise<boolean> {
      const client = getClient();
      const result = await client.delete(employerCompanies).where(eq(employerCompanies.id, id)).returning();
      return result.length > 0;
    },
  };
}

async function lookupNames(employerId: string, companyId: string): Promise<{ employerName: string; companyName: string }> {
  const client = getClient();
  const [employer] = await client.select({ name: employers.name }).from(employers).where(eq(employers.id, employerId));
  const [company] = await client.select({ name: companies.name }).from(companies).where(eq(companies.id, companyId));
  return {
    employerName: employer?.name || 'Unknown Employer',
    companyName: company?.name || 'Unknown Company',
  };
}

export const companyLoggingConfig = defineLoggingConfig<CompanyStorage>({
  module: 'companies',
  table: 'companies',
  hostEntityId: (args, result, before) => result?.id ?? before?.id ?? args[0],
  methods: {
    create: {
      getEntityId: (args, result) => result?.id || args[0]?.name || 'new company',
      metadataEntityId: (_args, result) => result?.id,
    },
    update: {},
    delete: {},
  },
});

export const employerCompanyLoggingConfig: StorageLoggingConfig<EmployerCompanyStorage> = {
  module: 'employer-companies',
  table: 'employer_companies',
  hostTable: 'employers',
  methods: {
    create: {
      enabled: true,
      getEntityId: (args, result) => result?.id || 'new employer-company',
      getHostEntityId: (args, result) => result?.employerId || args[0]?.employerId,
      after: async (args, result) => result,
      getDescription: async (args, result) => {
        const employerId = result?.employerId || args[0]?.employerId;
        const companyId = result?.companyId || args[0]?.companyId;
        if (!employerId || !companyId) return 'Created employer-company association';
        const { employerName, companyName } = await lookupNames(employerId, companyId);
        return `Associated employer '${employerName}' with company '${companyName}'`;
      },
    },
    delete: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args, result, beforeState) => beforeState?.employerId,
      before: async (args, storage) => await storage.get(args[0]),
      getDescription: async (args, result, beforeState) => {
        if (!beforeState?.employerId || !beforeState?.companyId) return 'Removed employer-company association';
        const { employerName, companyName } = await lookupNames(beforeState.employerId, beforeState.companyId);
        return `Removed employer '${employerName}' from company '${companyName}'`;
      },
    },
  },
};

/**
 * The composed `storage.employerCompanies`: one instance, with the logging and
 * read-cache wrappers this module's configs ask for already applied.
 *
 * Call this rather than `createEmployerCompanyStorageImpl()`, which is assembly-only — an
 * instance built here would silently skip them.
 */
export function createEmployerCompanyStorage(): EmployerCompanyStorage {
  return getStorage(employerCompanyStorage);
}

export const companyStorage = defineStorage({
  name: "companies",
  logging: companyLoggingConfig,
  build: () => createCompanyStorage(),
});

export const employerCompanyStorage = defineStorage({
  name: "employerCompanies",
  logging: employerCompanyLoggingConfig,
  build: () => createEmployerCompanyStorageImpl(),
});
