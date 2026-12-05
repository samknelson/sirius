import type { ComponentStartup } from "../../../../server/services/component/startup-types";
import { storage } from "../../../../server/storage";
import { requireComponent } from "../../../../server/modules/components";
import { getMembershipColumnSettings } from "../plugins/worker-list/settings";
import { pickFirstByAccountOrder, toChargeConfig } from "../../../../server/plugins/ledger/charge/charge-config-resolution";

export const registerWorkerDirectoryRoutes: NonNullable<ComponentStartup["registerEarlyRoutes"]> =
  (app, auth, permission, access) => {
    const available = requireComponent("cardcheck");
    app.get("/api/workers/list-settings", auth, available, permission("staff"), async (_req, res) => {
      try {
        const settings = await getMembershipColumnSettings();
        res.json({ displayMode: settings?.displayMode ?? "member-status",
          accountConfigured: !!settings?.accountId, cardcheckDefinitionIds: settings?.cardcheckDefinitionIds ?? [] });
      } catch {
        res.status(500).json({ message: "Failed to fetch worker list settings" });
      }
    });
    app.post("/api/workers/latest-dues", auth, available, permission("staff"), async (req, res) => {
      try {
        const { workerIds } = req.body;
        if (!Array.isArray(workerIds) || !workerIds.length) return res.json({});
        const limitedWorkerIds = workerIds.slice(0, 100);
        let accountId = (await getMembershipColumnSettings())?.accountId;
        if (!accountId) {
          const config = pickFirstByAccountOrder((await storage.pluginConfigs.search("charge", {
            pluginId: "btu-dues-allocation", enabled: true,
          })).map(toChargeConfig));
          accountId = (config?.settings as { accountIds?: string[] } | null)?.accountIds?.[0];
        }
        const duesMap: Record<string, { amount?: string; date?: string; balance?: string }> = {};
        if (accountId) {
          const [latest, balances] = await Promise.all([
            storage.ledger.entries.getLatestByAccountAndEntities(accountId, "worker", limitedWorkerIds),
            storage.ledger.entries.getBalancesByEntityAndAccount("worker", limitedWorkerIds, [accountId]),
          ]);
          for (const row of latest) duesMap[row.entityId] = { amount: row.amount, date: row.date };
          for (const row of balances) duesMap[row.entityId] = { ...duesMap[row.entityId], balance: row.total };
        }
        res.json(duesMap);
      } catch {
        res.status(500).json({ message: "Failed to fetch latest dues" });
      }
    });
    app.get("/api/options/cardcheck-definition", access("authenticated"), available, async (_req, res) => {
      try {
        const rows = await storage.cardcheckDefinitions.getAllCardcheckDefinitions();
        res.json(rows.map(({ id, name }) => ({ id, name })));
      } catch {
        res.status(500).json({ message: "Failed to fetch cardcheck definitions" });
      }
    });
    app.post("/api/workers/cardcheck-authorizations", auth, available, permission("staff"), async (req, res) => {
      try {
        const { workerIds } = req.body;
        if (!Array.isArray(workerIds) || workerIds.length === 0) return res.json({});
        const limitedWorkerIds = workerIds.slice(0, 100);
        const settings = await getMembershipColumnSettings();
        const signed = new Set(await storage.cardchecks.getSignedWorkerIds(limitedWorkerIds, settings?.cardcheckDefinitionIds ?? []));
        res.json(Object.fromEntries(limitedWorkerIds.map(id => [id, signed.has(id)])));
      } catch {
        res.status(500).json({ message: "Failed to fetch cardcheck authorizations" });
      }
    });
  };
