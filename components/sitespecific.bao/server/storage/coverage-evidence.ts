import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { trustWmb, workerRelations } from "@shared/schema";
import { getClient } from "../../../../server/storage/transaction-context";
import { tableExists as tableExistsUtil } from "../../../../server/storage/utils";

/** Subscriber and dependent rows used to select the BAO premium tier. */
export interface WmbPremiumCoverage {
  ownWmbId: string | null;
  dependentWmbIds: string[];
  employerId: string | null;
}

/** Distinct subscriber-benefit-month coverage group for provider premium backfill. */
export interface ProviderPremiumCoverageGroup {
  subscriberWorkerId: string;
  benefitId: string;
  year: number;
  month: number;
  ownWmbId: string | null;
  dependentWmbIds: string[];
  employerId: string | null;
}

/** Live coverage granting one flat employee contribution to a subscriber. */
export interface WmbEeContributionCoverage {
  subscriberWorkerId: string;
  benefitId: string;
  month: number;
  year: number;
  wmbIds: string[];
  /** Resolve each employer's historical policy; never guess across conflicts. */
  employerIds: string[];
}

export interface BaoCoverageEvidenceStorage {
  getPremiumCoverage(subscriberWorkerId: string, benefitId: string, month: number, year: number): Promise<WmbPremiumCoverage>;
  listPremiumCoverageByBenefits(
    benefitIds: string[],
    bounds?: { startYm?: string; endYm?: string },
  ): Promise<ProviderPremiumCoverageGroup[]>;
  getEeContributionCoverage(subscriberWorkerId: string, benefitId: string, month: number, year: number): Promise<WmbEeContributionCoverage | null>;
  /** Historical posted subjects are discovered separately from these live rows. */
  listEeContributionCoverage(): Promise<WmbEeContributionCoverage[]>;
}

function parseYmToInt(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  return y * 100 + m;
}

export function createCoverageEvidenceStorage(): BaoCoverageEvidenceStorage {
  return {
    async getPremiumCoverage(
      subscriberWorkerId: string,
      benefitId: string,
      month: number,
      year: number,
    ): Promise<WmbPremiumCoverage> {
      const client = getClient();
      const ownRows = await client
        .select({ id: trustWmb.id, employerId: trustWmb.employerId })
        .from(trustWmb)
        .where(and(
          eq(trustWmb.workerId, subscriberWorkerId), eq(trustWmb.benefitId, benefitId),
          eq(trustWmb.month, month), eq(trustWmb.year, year), isNull(trustWmb.sourceRelationId),
        ))
        .limit(1);
      const own = ownRows[0];
      let dependents: Array<{ id: string; employerId: string }> = [];
      if (await tableExistsUtil("worker_relations")) {
        dependents = await client
          .select({ id: trustWmb.id, employerId: trustWmb.employerId })
          .from(trustWmb)
          .innerJoin(workerRelations, eq(workerRelations.id, trustWmb.sourceRelationId))
          .where(and(
            eq(workerRelations.worker1, subscriberWorkerId), eq(trustWmb.benefitId, benefitId),
            eq(trustWmb.month, month), eq(trustWmb.year, year),
          ))
          .orderBy(asc(trustWmb.id));
      }
      return {
        ownWmbId: own?.id ?? null,
        dependentWmbIds: dependents.map(d => d.id),
        employerId: own?.employerId ?? dependents[0]?.employerId ?? null,
      };
    },

    async listPremiumCoverageByBenefits(
      benefitIds: string[],
      bounds?: { startYm?: string; endYm?: string },
    ): Promise<ProviderPremiumCoverageGroup[]> {
      if (benefitIds.length === 0) return [];
      const client = getClient();
      const boundConditions = [];
      if (bounds?.startYm) {
        const startInt = parseYmToInt(bounds.startYm);
        boundConditions.push(sql`(${trustWmb.year} * 100 + ${trustWmb.month}) >= ${startInt}`);
      }
      if (bounds?.endYm) {
        const endInt = parseYmToInt(bounds.endYm);
        boundConditions.push(sql`(${trustWmb.year} * 100 + ${trustWmb.month}) <= ${endInt}`);
      }

      const own = await client
        .select({
          subscriberWorkerId: trustWmb.workerId,
          benefitId: trustWmb.benefitId,
          year: trustWmb.year,
          month: trustWmb.month,
          id: trustWmb.id,
          employerId: trustWmb.employerId,
        })
        .from(trustWmb)
        .where(and(
          inArray(trustWmb.benefitId, benefitIds),
          isNull(trustWmb.sourceRelationId),
          ...boundConditions,
        ))
        .orderBy(asc(trustWmb.year), asc(trustWmb.month), asc(trustWmb.id));

      const dependent = (await tableExistsUtil("worker_relations"))
        ? await client
            .select({
              subscriberWorkerId: workerRelations.worker1,
              benefitId: trustWmb.benefitId,
              year: trustWmb.year,
              month: trustWmb.month,
              id: trustWmb.id,
              employerId: trustWmb.employerId,
            })
            .from(trustWmb)
            .innerJoin(workerRelations, eq(workerRelations.id, trustWmb.sourceRelationId))
            .where(and(
              inArray(trustWmb.benefitId, benefitIds),
              ...boundConditions,
            ))
            .orderBy(asc(trustWmb.year), asc(trustWmb.month), asc(trustWmb.id))
        : [];

      const groups = new Map<string, ProviderPremiumCoverageGroup>();
      for (const row of own) {
        const key = `${row.subscriberWorkerId}:${row.benefitId}:${row.year}:${row.month}`;
        const existing = groups.get(key);
        if (!existing) {
          groups.set(key, {
            subscriberWorkerId: row.subscriberWorkerId,
            benefitId: row.benefitId,
            year: row.year,
            month: row.month,
            ownWmbId: row.id,
            dependentWmbIds: [],
            employerId: row.employerId,
          });
        } else if (!existing.ownWmbId) {
          existing.ownWmbId = row.id;
          existing.employerId = row.employerId;
        }
      }
      for (const row of dependent) {
        const key = `${row.subscriberWorkerId}:${row.benefitId}:${row.year}:${row.month}`;
        const existing = groups.get(key);
        if (!existing) {
          groups.set(key, {
            subscriberWorkerId: row.subscriberWorkerId,
            benefitId: row.benefitId,
            year: row.year,
            month: row.month,
            ownWmbId: null,
            dependentWmbIds: [row.id],
            employerId: row.employerId,
          });
        } else {
          existing.dependentWmbIds.push(row.id);
          if (!existing.employerId) {
            existing.employerId = row.employerId;
          }
        }
      }

      return Array.from(groups.values()).sort((a, b) =>
        a.year - b.year
        || a.month - b.month
        || a.benefitId.localeCompare(b.benefitId)
        || a.subscriberWorkerId.localeCompare(b.subscriberWorkerId),
      );
    },

    async getEeContributionCoverage(
      subscriberWorkerId: string,
      benefitId: string,
      month: number,
      year: number,
    ): Promise<WmbEeContributionCoverage | null> {
      const client = getClient();
      const own = await client
        .select({ id: trustWmb.id, employerId: trustWmb.employerId })
        .from(trustWmb)
        .where(and(
          eq(trustWmb.workerId, subscriberWorkerId), eq(trustWmb.benefitId, benefitId),
          eq(trustWmb.month, month), eq(trustWmb.year, year), isNull(trustWmb.sourceRelationId),
        ))
        .orderBy(asc(trustWmb.id));
      let dependent: Array<{ id: string; employerId: string }> = [];
      if (await tableExistsUtil("worker_relations")) {
        dependent = await client
          .select({ id: trustWmb.id, employerId: trustWmb.employerId })
          .from(trustWmb)
          .innerJoin(workerRelations, eq(workerRelations.id, trustWmb.sourceRelationId))
          .where(and(
            eq(workerRelations.worker1, subscriberWorkerId), eq(trustWmb.benefitId, benefitId),
            eq(trustWmb.month, month), eq(trustWmb.year, year),
          ))
          .orderBy(asc(trustWmb.id));
      }
      const rows = [...own, ...dependent];
      if (rows.length === 0) return null;
      return {
        subscriberWorkerId, benefitId, month, year,
        wmbIds: rows.map(row => row.id),
        employerIds: Array.from(new Set(rows.map(row => row.employerId))).sort(),
      };
    },

    async listEeContributionCoverage(): Promise<WmbEeContributionCoverage[]> {
      const client = getClient();
      const own = await client
        .select({
          subscriberWorkerId: trustWmb.workerId, benefitId: trustWmb.benefitId,
          month: trustWmb.month, year: trustWmb.year, id: trustWmb.id, employerId: trustWmb.employerId,
        })
        .from(trustWmb)
        .where(isNull(trustWmb.sourceRelationId));
      const dependent = (await tableExistsUtil("worker_relations"))
        ? await client
          .select({
            subscriberWorkerId: workerRelations.worker1, benefitId: trustWmb.benefitId,
            month: trustWmb.month, year: trustWmb.year, id: trustWmb.id, employerId: trustWmb.employerId,
          })
          .from(trustWmb)
          .innerJoin(workerRelations, eq(workerRelations.id, trustWmb.sourceRelationId))
        : [];
      const groups = new Map<string, WmbEeContributionCoverage>();
      for (const row of [...own, ...dependent]) {
        const key = `${row.subscriberWorkerId}:${row.benefitId}:${row.year}:${row.month}`;
        const current = groups.get(key);
        if (current) {
          current.wmbIds.push(row.id);
          if (!current.employerIds.includes(row.employerId)) current.employerIds.push(row.employerId);
          continue;
        }
        groups.set(key, {
          subscriberWorkerId: row.subscriberWorkerId, benefitId: row.benefitId,
          month: row.month, year: row.year, wmbIds: [row.id], employerIds: [row.employerId],
        });
      }
      return Array.from(groups.values()).map(group => ({
        ...group, wmbIds: group.wmbIds.sort(), employerIds: group.employerIds.sort(),
      }));
    },
  };
}
