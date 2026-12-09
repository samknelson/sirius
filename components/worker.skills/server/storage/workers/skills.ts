import { defineStorage } from "../../../../../server/storage/registry";
import { createNoopValidator } from '../../../../../server/storage/utils/validation';
import { getClient } from '../../../../../server/storage/transaction-context';
import { 
  workerSkills,
  optionsSkills,
  type WorkerSkill, 
  type InsertWorkerSkill,
  type OptionsSkill
} from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { defineLoggingConfig, type StorageLoggingConfig } from "../../../../../server/storage/middleware/logging";
import { eventBus } from "../../../../../server/services/event-bus";
import { WORKER_SKILL_SAVED } from "../../events";

/**
 * Stub validator - add validation logic here when needed
 */
export const validate = createNoopValidator();

export interface WorkerSkillWithDetails extends WorkerSkill {
  skill?: OptionsSkill | null;
}

export interface WorkerSkillStorage {
  getAll(): Promise<WorkerSkill[]>;
  getByWorker(workerId: string): Promise<WorkerSkillWithDetails[]>;
  getByWorkerAndSkill(workerId: string, skillId: string): Promise<WorkerSkill | undefined>;
  get(id: string): Promise<WorkerSkill | undefined>;
  create(skill: InsertWorkerSkill & { message?: string }): Promise<WorkerSkill>;
  delete(id: string, message?: string): Promise<boolean>;
}

async function getSkillName(skillId: string): Promise<string> {
  const client = getClient();
  const [skill] = await client
    .select({ name: optionsSkills.name })
    .from(optionsSkills)
    .where(eq(optionsSkills.id, skillId));
  return skill?.name || 'Unknown Skill';
}

export const workerSkillLoggingConfig = defineLoggingConfig<WorkerSkillStorage>({
  module: 'worker-skills',
  table: 'worker_skills',
  hostTable: 'workers',
  state: { key: 'workerSkill' },
  hostEntityId: (args, result, before) =>
    before?.workerSkill?.workerId ?? result?.workerId ?? args[0]?.workerId,
  methods: {
    create: {
      getEntityId: (args, result) => result?.id || 'new worker skill',
      getDescription: async (args, result) => {
        const { storage } = await import('../../../../../server/storage');
        const workerName = await storage.workers.getWorkerDisplayName(result?.workerId || args[0]?.workerId);
        const skillName = await getSkillName(result?.skillId || args[0]?.skillId);
        const message = args[0]?.message;
        const baseDesc = `Added skill "${skillName}" to ${workerName}`;
        return message ? `${baseDesc}: ${message}` : baseDesc;
      },
    },
    delete: {
      getDescription: async (args, result, beforeState) => {
        const { storage } = await import('../../../../../server/storage');
        const workerName = await storage.workers.getWorkerDisplayName(beforeState?.workerSkill?.workerId);
        const skillName = await getSkillName(beforeState?.workerSkill?.skillId || '');
        const message = args[1];
        const baseDesc = `Removed skill "${skillName}" from ${workerName}`;
        return message ? `${baseDesc}: ${message}` : baseDesc;
      },
    },
  },
});

export function createWorkerSkillStorage(): WorkerSkillStorage {
  return {
    async getAll(): Promise<WorkerSkill[]> {
      const client = getClient();
      return client.select().from(workerSkills);
    },

    async getByWorker(workerId: string): Promise<WorkerSkillWithDetails[]> {
      const client = getClient();
      const results = await client
        .select({
          workerSkill: workerSkills,
          skill: optionsSkills,
        })
        .from(workerSkills)
        .leftJoin(optionsSkills, eq(workerSkills.skillId, optionsSkills.id))
        .where(eq(workerSkills.workerId, workerId));
      
      return results.map(r => ({
        ...r.workerSkill,
        skill: r.skill,
      }));
    },

    async get(id: string): Promise<WorkerSkill | undefined> {
      const client = getClient();
      const [result] = await client
        .select()
        .from(workerSkills)
        .where(eq(workerSkills.id, id));
      return result;
    },

    async getByWorkerAndSkill(workerId: string, skillId: string): Promise<WorkerSkill | undefined> {
      const client = getClient();
      const [result] = await client
        .select()
        .from(workerSkills)
        .where(and(eq(workerSkills.workerId, workerId), eq(workerSkills.skillId, skillId)));
      return result;
    },

    async create(data: InsertWorkerSkill & { message?: string }): Promise<WorkerSkill> {
      validate.validateOrThrow(data);
      const client = getClient();
      const { message, ...insertData } = data;
      const [result] = await client
        .insert(workerSkills)
        .values(insertData)
        .returning();
      
      setImmediate(() => {
        eventBus.emit(WORKER_SKILL_SAVED, {
          workerSkillId: result.id,
          workerId: result.workerId,
          skillId: result.skillId,
        });
      });
      
      return result;
    },

    async delete(id: string, message?: string): Promise<boolean> {
      const client = getClient();
      const [deleted] = await client
        .delete(workerSkills)
        .where(eq(workerSkills.id, id))
        .returning();
      
      if (deleted) {
        setImmediate(() => {
          eventBus.emit(WORKER_SKILL_SAVED, {
            workerSkillId: deleted.id,
            workerId: deleted.workerId,
            skillId: deleted.skillId,
            isDeleted: true,
          });
        });
      }
      
      return !!deleted;
    },
  };
}

export const workerSkillStorage = defineStorage({
  name: "workerSkills",
  logging: workerSkillLoggingConfig,
  build: () => createWorkerSkillStorage(),
});
