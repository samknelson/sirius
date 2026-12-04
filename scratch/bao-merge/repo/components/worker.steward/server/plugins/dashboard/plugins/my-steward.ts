import { registerDashboardPlugin } from "../../../../../../server/plugins/dashboard/registry";
import type { DashboardPlugin } from "../../../../../../server/plugins/dashboard/types";
import { resolveLinkedWorkerId } from "../../../../../../server/auth/worker-link";
import { workerStewardAssignments, workers, contacts } from "@shared/schema";
import { and, eq } from "drizzle-orm";

interface MyStewardDetails {
  id: string;
  workerId: string;
  displayName: string;
  email: string | null;
  phone: string | null;
}

export const myStewardPlugin: DashboardPlugin = {
  id: "my-steward",
  name: "My Steward",
  description: "Display stewards assigned to your home employer and bargaining unit",
  requiredComponent: "worker.steward",
  needsReadOnlyDb: true,

  async content(ctx) {
    const dbUser = ctx.dbUser;
    if (!dbUser.email) {
      return { stewards: [], worker: null };
    }

    // Same resolution /api/auth/user uses (identity metadata preferred; no
    // email fallback for S1-migrated accounts — see server/auth/worker-link).
    const workerId = await resolveLinkedWorkerId(dbUser);
    const worker = workerId ? await ctx.storage.workers.getWorker(workerId) : undefined;
    if (!worker) {
      return { stewards: [], worker: null };
    }

    const employer = worker.denormHomeEmployerId
      ? await ctx.storage.employers.getEmployer(worker.denormHomeEmployerId)
      : null;
    const bargainingUnit = worker.bargainingUnitId
      ? await ctx.storage.bargainingUnits.getBargainingUnitById(worker.bargainingUnitId)
      : null;

    if (!worker.denormHomeEmployerId || !worker.bargainingUnitId) {
      return {
        stewards: [],
        worker: { id: worker.id },
        employer: employer ? { id: employer.id, name: employer.name } : null,
        bargainingUnit: bargainingUnit
          ? { id: bargainingUnit.id, name: bargainingUnit.name }
          : null,
      };
    }

    const homeEmployerId = worker.denormHomeEmployerId;
    const workerBargainingUnitId = worker.bargainingUnitId;
    const assignments = await ctx.storage.readOnly.query(
      async (client): Promise<MyStewardDetails[]> => {
        const rows = await client
          .select({
            id: workerStewardAssignments.id,
            workerId: workerStewardAssignments.workerId,
            displayName: contacts.displayName,
            email: contacts.email,
          })
          .from(workerStewardAssignments)
          .innerJoin(workers, eq(workerStewardAssignments.workerId, workers.id))
          .innerJoin(contacts, eq(workers.contactId, contacts.id))
          .where(
            and(
              eq(workerStewardAssignments.employerId, homeEmployerId),
              eq(workerStewardAssignments.bargainingUnitId, workerBargainingUnitId),
            ),
          );

        return rows.map((row) => ({
          id: row.id,
          workerId: row.workerId,
          displayName: row.displayName,
          email: row.email,
          phone: null,
        }));
      },
    );

    const stewardsWithPhones = await Promise.all(
      assignments.map(async (steward) => {
        const stewardWorker = await ctx.storage.workers.getWorker(steward.workerId);
        if (!stewardWorker) return steward;
        const phoneNumbers = await ctx.storage.contacts.phoneNumbers.getPhoneNumbersByContact(
          stewardWorker.contactId,
        );
        const primaryPhone =
          phoneNumbers.find((p) => p.isPrimary)?.phoneNumber ||
          phoneNumbers[0]?.phoneNumber ||
          null;
        return { ...steward, phone: primaryPhone };
      }),
    );

    return {
      stewards: stewardsWithPhones,
      worker: { id: worker.id },
      employer: employer ? { id: employer.id, name: employer.name } : null,
      bargainingUnit: bargainingUnit
        ? { id: bargainingUnit.id, name: bargainingUnit.name }
        : null,
    };
  },

  client: {
    component: "my-steward:MySteward",
    order: 7,
  },
};

registerDashboardPlugin(myStewardPlugin);
