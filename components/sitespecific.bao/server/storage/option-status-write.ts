import { and, eq, sql } from "drizzle-orm";
import { optionsBaoCaseStatus, sitespecificBaoCases as cases } from "../../shared/schema/sitespecific/bao/schema";
import type { OptionsBeforeWrite } from "../../../../server/storage/unified-options";
import { OptionsWriteError } from "../../../../server/storage/options-write-error";
import { isComponentEnabledSync } from "../../../../server/services/component/cache";

/** Holds the same status-row UPDATE lock that competes with case writes' SHARE locks. */
export const beforeCaseStatusWrite: OptionsBeforeWrite = async ({ client, values, ...operation }) => {
  if (!isComponentEnabledSync("sitespecific.bao") || operation.operation !== "update" ||
      (values.closed === undefined && values.caseTypeId === undefined)) return;
  const statusId = operation.id;
  if (values.closed !== undefined && typeof values.closed !== "boolean") {
    throw new OptionsWriteError(400, "closed must be a boolean");
  }
  const [current] = await client.select().from(optionsBaoCaseStatus)
    .where(eq(optionsBaoCaseStatus.id, statusId)).for("update");
  if (!current) return;
  if (values.caseTypeId !== undefined && values.caseTypeId !== current.caseTypeId) {
    const [row] = await client.select({ count: sql<number>`count(*)::int` }).from(cases)
      .where(eq(cases.statusId, statusId));
    if (Number(row?.count ?? 0) > 0) {
      throw new OptionsWriteError(409, "A BAO case status that is in use cannot change case type.");
    }
  }
  const nextClosed = values.closed ?? current.closed;
  if (nextClosed !== current.closed) {
    const conflict = nextClosed
      ? sql`(${cases.resolutionId} IS NULL OR ${cases.resolutionYmd} IS NULL)`
      : sql`(${cases.resolutionId} IS NOT NULL OR ${cases.resolutionYmd} IS NOT NULL)`;
    const [row] = await client.select({ count: sql<number>`count(*)::int` }).from(cases)
      .where(and(eq(cases.statusId, statusId), conflict));
    if (Number(row?.count ?? 0) > 0) {
      throw new OptionsWriteError(409, "This classification change would invalidate existing BAO cases. Transition those cases first.");
    }
  }
};
