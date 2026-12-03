import type { Request } from "express";
import type { User } from "@shared/schema";
import type { DashboardPlugin } from "../../../../server/plugins/dashboard/types";
import { checkAccess } from "../../../../server/services/access-policy-evaluator";
import { enforcePluginGating } from "../../../../server/plugins/_core/gating";

/** Staff-selected coverage never borrows the member dashboard's identity. */
export async function checkStaffWorkerCoverageAccess(
  plugin: DashboardPlugin,
  req: Request,
  user: User,
): Promise<{ ok: true; workerId: string } | { ok: false; status: number; message: string }> {
  const workerId = req.query.workerId;
  if (typeof workerId !== "string" || !workerId.trim() || req.query.targetUserId) {
    return { ok: false, status: 400, message: "A workerId is required without targetUserId" };
  }
  const staff = await checkAccess("staff", user);
  const workerAccess = staff.granted
    ? await checkAccess("worker.view", user, workerId)
    : { granted: false };
  if (!staff.granted || !workerAccess.granted) {
    return { ok: false, status: 403, message: "Staff access to this worker is required" };
  }
  const gating = await enforcePluginGating(plugin, req);
  if (!gating.ok) return gating;
  return { ok: true, workerId };
}
