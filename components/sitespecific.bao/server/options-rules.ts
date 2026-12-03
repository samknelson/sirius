import { getOptionsStorage } from "../../../server/modules/options-registry";
import { storage } from "../../../server/storage";
import type { OptionsResolvedImport } from "../../../server/modules/options-contributions";

export async function validateBaoCaseStatusWrite(
  values: Readonly<Record<string, any>>,
  currentId?: string,
  current?: Readonly<Record<string, any>> | null,
): Promise<string | null> {
  if (values.closed !== undefined && typeof values.closed !== "boolean") return "closed must be a boolean";
  const duration = values.durationDays;
  if (duration !== undefined && duration !== null &&
      (typeof duration !== "number" || !Number.isInteger(duration) || duration < 1)) {
    return "Duration must be a positive whole number of days";
  }
  const statuses = await getOptionsStorage().list("bao-case-status");
  const nextCaseTypeId = values.caseTypeId ?? current?.caseTypeId;
  if (currentId && values.caseTypeId !== undefined && values.caseTypeId !== current?.caseTypeId) {
    if (await storage.baoCases.countByStatus(currentId) > 0) {
      return "A BAO case status that is in use cannot change case type";
    }
    if (statuses.some((status: any) => status.id !== currentId &&
        status.lapseStatusId === currentId && status.caseTypeId !== nextCaseTypeId)) {
      return "A BAO case status used as a lapse destination cannot change to an incompatible case type";
    }
  }
  const effectiveClosed = values.closed ?? current?.closed;
  const effectiveDefaultResolutionId = values.defaultResolutionId !== undefined
    ? values.defaultResolutionId : current?.defaultResolutionId;
  if (currentId && effectiveClosed === true && !effectiveDefaultResolutionId &&
      statuses.some((status: any) => status.id !== currentId && status.lapseStatusId === currentId)) {
    return "A status used as a lapse destination cannot be closed without a default resolution";
  }
  const lapseStatusId = values.lapseStatusId !== undefined ? values.lapseStatusId : current?.lapseStatusId;
  if (lapseStatusId === undefined || lapseStatusId === null) return null;
  if (typeof lapseStatusId !== "string" || lapseStatusId.trim() === "") return "Lapse status must be a valid BAO case status";
  if (currentId && lapseStatusId === currentId) return "A status cannot lapse to itself";
  const target = statuses.find((status: any) => status.id === lapseStatusId);
  if (!target || target.caseTypeId !== nextCaseTypeId) return "Lapse status must belong to the same case type";
  if (target.closed && !target.defaultResolutionId) return "A closed lapse status must have a default resolution";
  return null;
}

export function validateBaoStatusImport({ rows, items }: OptionsResolvedImport): void {
  const byPosition = new Map(items.map(item => [item.position, item]));
  for (const item of items) {
    const row = rows.get(item.key)!;
    const targetKey = row.lapseStatusId;
    if (!targetKey) continue;
    if (targetKey === item.key) {
      item.errors.push("A status cannot lapse to itself");
      continue;
    }
    if (typeof targetKey === "string" && targetKey.startsWith("new:")) {
      const targetPlan = byPosition.get(Number(targetKey.slice(4)));
      if (!targetPlan || targetPlan.existing || targetPlan.action !== "create") {
        item.errors.push("Lapse status references a record that will not be created");
        continue;
      }
    }
    const target = rows.get(targetKey);
    if (!target || target.caseTypeId !== row.caseTypeId) item.errors.push("Lapse status must belong to the same case type");
    else if (target.closed && !target.defaultResolutionId) item.errors.push("A closed lapse status must have a default resolution");
  }
}

export async function guardBaoOptionDelete(type: string, id: string): Promise<{ status: number; message: string } | null> {
  if (type === "bao-notes-tag-type") {
    const tags = await getOptionsStorage().list("bao-notes-tag");
    const count = tags.filter((tag: any) => tag.tagTypeId === id).length;
    if (count) return { status: 409, message: `This tag type has ${count} tag${count === 1 ? "" : "s"} under it and cannot be deleted. Delete or re-type those tags first.` };
  }
  if (type === "bao-case-status") {
    if (await storage.baoCases.countByStatus(id) > 0) {
      return { status: 409, message: "This BAO case status is in use and cannot be deleted." };
    }
    const inbound = (await getOptionsStorage().list("bao-case-status")).filter((status: any) => status.lapseStatusId === id);
    if (inbound.length) return {
      status: 409,
      message: `This BAO case status is the lapse destination for ${inbound.length} other status${inbound.length === 1 ? "" : "es"} and cannot be deleted. Clear those lapse settings first.`,
    };
  }
  if (type === "bao-case-resolution" && await storage.baoCases.countByResolution(id) > 0) {
    return { status: 409, message: "This BAO case resolution is in use and cannot be deleted." };
  }
  return null;
}
