import { registerDashboardPlugin } from "../../../../../../server/plugins/dashboard/registry";
import type { DashboardPlugin } from "../../../../../../server/plugins/dashboard/types";
import { resolveLinkedWorkerId } from "../../../../../../server/auth/worker-link";
import { buildWorkerCoverageSummary } from "../../../services/sitespecific/bao/worker-coverage-dashboard";
import { checkStaffWorkerCoverageAccess } from "../../../services/dashboard-access";

export const baoWorkerCoveragePlugin: DashboardPlugin = {
  id: "bao-worker-coverage",
  name: "Worker Coverage",
  description: "Current BAO coverage and hours thresholds for upcoming coverage months",
  requiredComponent: "sitespecific.bao",

  initialRoleIds: async ({ storage }) =>
    (await storage.users.getRolesWithPermission("worker")).map(role => role.id),

  actionContexts: {
    async "staff-worker"({ req, dbUser }) {
      const access = await checkStaffWorkerCoverageAccess(baoWorkerCoveragePlugin, req, dbUser);
      return access.ok ? { ok: true, query: { workerId: access.workerId } } : access;
    },
  },

  content: {
    async ""(ctx) {
      if (!(await ctx.storage.users.userHasPermission(ctx.dbUser.id, "worker"))) {
        throw Object.assign(new Error("Worker access required"), { status: 403 });
      }
      // Always resolve from the effective dashboard user supplied by the
      // registry. Never accept a worker id from query/settings as a data scope.
      const workerId = await resolveLinkedWorkerId(ctx.dbUser);
      if (!workerId) {
        return {
          state: "unlinked",
          message: "No worker record is linked to this account.",
        };
      }
      const worker = await ctx.storage.workers.getWorker(workerId);
      if (!worker) {
        return {
          state: "unavailable",
          message: "The linked worker record is unavailable.",
        };
      }
      return buildWorkerCoverageSummary(ctx.storage, workerId);
    },
    async "staff-worker"(ctx) {
      // The action context checked staff + worker.view before this resolver.
      const workerId = ctx.query.workerId as string;
      const worker = await ctx.storage.workers.getWorker(workerId);
      if (!worker) throw Object.assign(new Error("Worker not found"), { status: 404 });
      return buildWorkerCoverageSummary(ctx.storage, worker.id);
    },
  },

  client: {
    component: "bao-worker-coverage:BaoWorkerCoverage",
    order: 5,
    fullWidth: true,
    requiredPermissions: ["worker"],
  },
};

registerDashboardPlugin(baoWorkerCoveragePlugin);