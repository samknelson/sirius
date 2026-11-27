import { registerDashboardPlugin } from "../registry";
import { getAccessStorage } from "../../../services/access-policy-evaluator";
import { isComponentEnabledSync } from "../../../services/component/cache";
import type { DashboardPlugin } from "../types";
import { wizardEmployerMonthly, wizards } from "@shared/schema";
import { and, or, inArray, eq, desc } from "drizzle-orm";
import { alterHooks } from "@shared/alter";

/** Components may offer the upload kinds shown beside each employer. */
export const myShopsUploadTypes = alterHooks.declareSync<string[], void>({
  id: "dashboard.my-shops.upload-types",
  description: "Upload types displayed by the My Shops dashboard",
  semantics: "Add upload type IDs; this does not grant access to the uploads.",
});

interface LatestCompletedWizardForEmployer {
  employerId: string;
  year: number;
  month: number;
  wizardType: string;
  completedAt: Date | null;
}

export const myShopsPlugin: DashboardPlugin = {
  id: "my-shops",
  name: "My Shops",
  description:
    "Display employers the current user is a contact for, with latest uploads and ledger balances",
  needsReadOnlyDb: true,

  async content(ctx) {
    const dbUser = ctx.dbUser;

    const accessStorage = getAccessStorage();
    if (!accessStorage) {
      throw Object.assign(new Error("Access storage not initialized"), { status: 500 });
    }
    const hasEmployerPerm = await accessStorage.hasPermission(dbUser.id, "employer");
    if (!hasEmployerPerm) {
      throw Object.assign(new Error("Access denied"), { status: 403 });
    }

    if (!dbUser.email) {
      return [];
    }

    const contact = await ctx.storage.contacts.getContactByEmail(dbUser.email);
    if (!contact) {
      return [];
    }

    const employerContactRecords = await ctx.storage.employerContacts.listByContactId(contact.id);
    const employerIds = Array.from(new Set(employerContactRecords.map((ec) => ec.employerId)));
    if (employerIds.length === 0) {
      return [];
    }

    const employersList = await Promise.all(
      employerIds.map((id) => ctx.storage.employers.getEmployer(id)),
    );
    const activeEmployers = employersList.filter(
      (emp): emp is NonNullable<typeof emp> => emp !== null && emp !== undefined,
    );
    if (activeEmployers.length === 0) {
      return [];
    }

    const activeIds = activeEmployers.map((e) => e.id);

    // Company enrichment: only when the employer.company component is enabled,
    // and degrade gracefully (no company grouping) if the tables are absent.
    let companyByEmployer = new Map<string, { companyId: string; companyName: string }>();
    if (isComponentEnabledSync("employer.company")) {
      try {
        companyByEmployer =
          await ctx.storage.employerCompanies.getByEmployerIdsWithCompanyName(activeIds);
      } catch (enrichError: any) {
        const isTableMissing =
          enrichError?.message?.includes("relation") &&
          enrichError?.message?.includes("does not exist");
        if (!isTableMissing) {
          console.error("Error enriching My Shops with company data:", enrichError);
        }
      }
    }
    const uploadTypes = alterHooks.runSync(myShopsUploadTypes, [], undefined);

    const latestWizards = await ctx.storage.readOnly.query(
      async (client): Promise<LatestCompletedWizardForEmployer[]> => {
        if (activeIds.length === 0 || uploadTypes.length === 0) {
          return [];
        }
        const rows = await client
          .select({
            employerId: wizardEmployerMonthly.employerId,
            year: wizardEmployerMonthly.year,
            month: wizardEmployerMonthly.month,
            wizardType: wizards.type,
            completedAt: wizards.date,
          })
          .from(wizardEmployerMonthly)
          .innerJoin(wizards, eq(wizardEmployerMonthly.wizardId, wizards.id))
          .where(
            and(
              inArray(wizardEmployerMonthly.employerId, activeIds),
              or(eq(wizards.status, "complete"), eq(wizards.status, "completed")),
              inArray(wizards.type, uploadTypes),
            ),
          )
          .orderBy(
            desc(wizardEmployerMonthly.year),
            desc(wizardEmployerMonthly.month),
            desc(wizards.date),
          );

        const seen = new Set<string>();
        const result: LatestCompletedWizardForEmployer[] = [];
        for (const row of rows) {
          if (seen.has(row.employerId)) continue;
          seen.add(row.employerId);
          result.push(row);
        }
        return result;
      },
    );

    const latestByEmployer = new Map<string, (typeof latestWizards)[0]>();
    for (const row of latestWizards) {
      latestByEmployer.set(row.employerId, row);
    }

    const ledgerEnabled = isComponentEnabledSync("ledger");
    let eaRows: Array<{
      eaId: string;
      entityId: string;
      accountId: string;
      accountName: string | null;
    }> = [];
    let balanceMap = new Map<string, string>();

    if (ledgerEnabled) {
      eaRows = await ctx.storage.ledger.ea.getByEntityIdsWithAccount("employer", activeIds);
      const eaIds = eaRows.map((r) => r.eaId);
      balanceMap = await ctx.storage.ledger.entries.getBalancesByEaIds(eaIds);
    }

    return activeEmployers.map((emp) => {
      const latestWiz = latestByEmployer.get(emp.id);
      const empEaRows = eaRows.filter((r) => r.entityId === emp.id);
      const company = companyByEmployer.get(emp.id);
      return {
        employerId: emp.id,
        employerName: emp.name,
        companyId: company?.companyId ?? null,
        companyName: company?.companyName ?? null,
        latestWizard: latestWiz
          ? {
              type: latestWiz.wizardType,
              year: latestWiz.year,
              month: latestWiz.month,
              completedAt: latestWiz.completedAt?.toISOString() ?? null,
            }
          : null,
        accounts: empEaRows.map((ea) => ({
          accountId: ea.accountId,
          accountName: ea.accountName ?? "Account",
          balance: balanceMap.get(ea.eaId) ?? "0.00",
        })),
      };
    });
  },

  client: {
    component: "my-shops:MyShops",
    order: 8,
    requiredPermissions: ["employer"],
  },
};

registerDashboardPlugin(myShopsPlugin);
