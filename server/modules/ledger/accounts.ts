import type { Express } from "express";
import { getDatabaseError } from "@shared/utils/database-error";
import { storage } from "../../storage";
import { insertLedgerAccountSchema, updateLedgerAccountSchema, ledgerAccountDataSchema } from "@shared/schema";
import { assertUnchangedLedgerIdentity, ACCOUNT_IDENTITY_FIELDS, ACCOUNT_CURRENCY_MESSAGE, ledgerIdentityConflictMessage } from "@shared/ledger/immutable-identity";
import { getAllCurrencies, hasCurrency } from "@shared/currency";
import { requireAccess } from "../../services/access-policy-evaluator";
import { requireComponent } from "../components";
import { respondWithTransactions } from "./transaction-query";
import { checkPaymentGatewayConfig } from "./payment-gateway-capability";

const SIRIUS_ID_UNIQUE_CONSTRAINT = "ledger_accounts_sirius_id_unique";

/**
 * A duplicate Sirius ID is an author mistake, not a server fault. Without this
 * the generic 500 handler reports "Failed to save" and never names the field.
 */
function isDuplicateSiriusId(error: unknown): boolean {
  const e = getDatabaseError(error);
  return e?.code === "23505" && e?.constraint === SIRIUS_ID_UNIQUE_CONSTRAINT;
}

const DUPLICATE_SIRIUS_ID_MESSAGE =
  "That Sirius ID is already used by another ledger account. Sirius IDs must be unique.";

export function registerLedgerAccountRoutes(app: Express) {
  // GET /api/ledger/currencies - Get all available currencies
  app.get("/api/ledger/currencies", requireComponent("ledger"), requireAccess('staff'), async (req, res) => {
    try {
      const currencies = getAllCurrencies().map(c => ({
        code: c.code,
        label: c.label,
        precision: c.precision,
        symbol: c.symbol,
        symbolPosition: c.symbolPosition,
      }));
      res.json(currencies);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch currencies" });
    }
  });
  // GET /api/ledger/accounts - Get all ledger accounts (accessible to all authenticated users)
  app.get("/api/ledger/accounts", requireComponent("ledger"), requireAccess('authenticated'), async (req, res) => {
    try {
      const accounts = await storage.ledger.accounts.getAll();
      res.json(accounts);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch ledger accounts" });
    }
  });

  // GET /api/ledger/accounts/:id - Get a specific ledger account (accessible to all authenticated users - contains only non-sensitive settings)
  app.get("/api/ledger/accounts/:id", requireComponent("ledger"), requireAccess('authenticated'), async (req, res) => {
    try {
      const { id } = req.params;
      const account = await storage.ledger.accounts.get(id);
      
      if (!account) {
        res.status(404).json({ message: "Ledger account not found" });
        return;
      }
      
      // Prevent browser caching to ensure currency code is always fresh
      res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');
      res.json(account);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch ledger account" });
    }
  });

  // POST /api/ledger/accounts - Create a new ledger account
  app.post("/api/ledger/accounts", requireComponent("ledger"), requireAccess('staff'), async (req, res) => {
    try {
      const validatedData = insertLedgerAccountSchema.parse(req.body);
      
      // Validate currency code exists in registry
      const currencyCode = validatedData.currencyCode || "USD";
      if (!hasCurrency(currencyCode)) {
        res.status(400).json({ message: `Invalid currency code: ${currencyCode}` });
        return;
      }

      // The FK only proves the id is a wc-vendors config; since that kind is
      // component-neutral it can name a vendor that is not a payment gateway.
      // Refuse it here so a crafted request cannot park an unusable vendor on
      // the account and surface as an unsupported-operation error later.
      if (validatedData.gatewayConfigId) {
        const problem = await checkPaymentGatewayConfig(validatedData.gatewayConfigId);
        if (problem) {
          res.status(problem.status).json({ message: problem.message });
          return;
        }
      }
      
      const account = await storage.ledger.accounts.create(validatedData);
      res.status(201).json(account);
    } catch (error) {
      if (error instanceof Error && error.name === "ZodError") {
        res.status(400).json({ message: "Invalid ledger account data" });
      } else if (isDuplicateSiriusId(error)) {
        res.status(409).json({ message: DUPLICATE_SIRIUS_ID_MESSAGE });
      } else {
        res.status(500).json({ message: "Failed to create ledger account" });
      }
    }
  });

  // PUT /api/ledger/accounts/:id - Update a ledger account
  app.put("/api/ledger/accounts/:id", requireComponent("ledger"), requireAccess('staff'), async (req, res) => {
    try {
      const { id } = req.params;
      const existing = await storage.ledger.accounts.get(id);
      if (!existing) return void res.status(404).json({ message: "Ledger account not found" });
      assertUnchangedLedgerIdentity(existing, req.body ?? {}, ACCOUNT_IDENTITY_FIELDS, ACCOUNT_CURRENCY_MESSAGE);
      const validatedData = updateLedgerAccountSchema.parse(req.body);

      // Prevent currencyCode from being updated - it's immutable after creation
      const { currencyCode, ...safeUpdateData } = validatedData;

      // Same guard as create: a wc-vendors config is not necessarily a payment
      // gateway. Clearing the link (null) stays allowed.
      if (safeUpdateData.gatewayConfigId) {
        const problem = await checkPaymentGatewayConfig(safeUpdateData.gatewayConfigId);
        if (problem) {
          res.status(problem.status).json({ message: problem.message });
          return;
        }
      }

      const account = await storage.ledger.accounts.update(id, safeUpdateData);
      
      if (!account) {
        res.status(404).json({ message: "Ledger account not found" });
        return;
      }
      
      res.json(account);
    } catch (error) {
      if (error instanceof Error && error.name === "ZodError") {
        res.status(400).json({ message: "Invalid ledger account data" });
      } else if (isDuplicateSiriusId(error)) {
        res.status(409).json({ message: DUPLICATE_SIRIUS_ID_MESSAGE });
      } else {
        const conflict = ledgerIdentityConflictMessage(error);
        res.status(conflict ? 409 : 500).json({ message: conflict ?? "Failed to update ledger account" });
      }
    }
  });

  // PATCH /api/ledger/accounts/:id - Update account data field only
  app.patch("/api/ledger/accounts/:id", requireComponent("ledger"), requireAccess('staff'), async (req, res) => {
    try {
      const { id } = req.params;
      const { data } = req.body;
      // PATCH edits settings, but must not silently discard a currency change.
      const existing = await storage.ledger.accounts.get(id);
      if (!existing) return void res.status(404).json({ message: "Ledger account not found" });
      assertUnchangedLedgerIdentity(existing, req.body ?? {}, ACCOUNT_IDENTITY_FIELDS, ACCOUNT_CURRENCY_MESSAGE);
      
      // Validate the data structure - explicitly handle undefined and null
      let validatedData;
      if (data === undefined || data === null) {
        validatedData = null;
      } else {
        validatedData = ledgerAccountDataSchema.parse(data);
      }
      
      const account = await storage.ledger.accounts.update(id, { data: validatedData });
      
      if (!account) {
        res.status(404).json({ message: "Ledger account not found" });
        return;
      }
      
      res.json(account);
    } catch (error) {
      if (error instanceof Error && error.name === "ZodError") {
        res.status(400).json({ message: "Invalid account data format" });
      } else {
        const conflict = ledgerIdentityConflictMessage(error);
        res.status(conflict ? 409 : 500).json({ message: conflict ?? "Failed to update ledger account settings" });
      }
    }
  });

  // DELETE /api/ledger/accounts/:id - Delete a ledger account
  app.delete("/api/ledger/accounts/:id", requireComponent("ledger"), requireAccess('staff'), async (req, res) => {
    try {
      const { id } = req.params;
      const success = await storage.ledger.accounts.delete(id);
      
      if (!success) {
        res.status(404).json({ message: "Ledger account not found" });
        return;
      }
      
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete ledger account" });
    }
  });

  // GET /api/ledger/accounts/:id/participants - Get account participants with pagination
  app.get("/api/ledger/accounts/:id/participants", requireComponent("ledger"), requireAccess('staff'), async (req, res) => {
    try {
      const { id } = req.params;
      const limit = parseInt(req.query.limit as string) || 20;
      const offset = parseInt(req.query.offset as string) || 0;

      const workersNonzero = req.query.workersNonzero === "true";
      const result = await storage.ledger.accounts.getParticipants(id, limit, offset, workersNonzero);
      res.json(result);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch account participants" });
    }
  });

  // GET /api/ledger/accounts/:id/summary - Monthly summary grid (charges/payments per month)
  app.get("/api/ledger/accounts/:id/summary", requireComponent("ledger"), requireAccess('staff'), async (req, res) => {
    try {
      const { id } = req.params;
      const basisRaw = (req.query.basis as string) || 'accrual';
      const monthsRaw = parseInt((req.query.months as string) || '12', 10);

      const basis: 'cash' | 'accrual' = basisRaw === 'cash' ? 'cash' : 'accrual';
      const months = monthsRaw === 6 ? 6 : 12;

      const account = await storage.ledger.accounts.get(id);
      if (!account) {
        res.status(404).json({ message: "Ledger account not found" });
        return;
      }

      // Build N month keys ending at the current month, oldest first
      const now = new Date();
      const monthKeys: string[] = [];
      for (let i = months - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        monthKeys.push(ym);
      }

      const accountData = (account.data ?? {}) as { summarizeByEa?: boolean };
      const summarizeByEa = accountData.summarizeByEa === true;

      const rows = await storage.ledger.entries.getAccountMonthlySummary(id, basis, monthKeys);
      const eaRows = summarizeByEa
        ? await storage.ledger.entries.getAccountMonthlySummaryByEa(id, basis, monthKeys)
        : undefined;
      res.json({
        accountId: id,
        currencyCode: account.currencyCode,
        basis,
        months,
        monthKeys,
        summarizeByEa,
        rows,
        ...(eaRows !== undefined ? { eaRows } : {}),
      });
    } catch (error) {
      console.error("Error fetching account summary:", error);
      res.status(500).json({ message: "Failed to fetch account summary" });
    }
  });

  // GET /api/ledger/accounts/:id/summary/drilldown - Ledger rows for a single month + side
  app.get("/api/ledger/accounts/:id/summary/drilldown", requireComponent("ledger"), requireAccess('staff'), async (req, res) => {
    try {
      const { id } = req.params;
      const basisRaw = (req.query.basis as string) || 'accrual';
      const sideRaw = (req.query.side as string) || 'charges';
      const ym = (req.query.ym as string) || '';
      const eaIdRaw = typeof req.query.eaId === 'string' ? req.query.eaId.trim() : '';
      const eaId = eaIdRaw || undefined;

      if (!/^\d{4}-\d{2}$/.test(ym)) {
        res.status(400).json({ message: "ym must be in YYYY-MM format" });
        return;
      }

      const basis: 'cash' | 'accrual' = basisRaw === 'cash' ? 'cash' : 'accrual';
      const side: 'charges' | 'payments' = sideRaw === 'payments' ? 'payments' : 'charges';

      const account = await storage.ledger.accounts.get(id);
      if (!account) {
        res.status(404).json({ message: "Ledger account not found" });
        return;
      }

      const entries = await storage.ledger.entries.getAccountMonthDrilldown(id, basis, ym, side, eaId);
      res.json({
        accountId: id,
        currencyCode: account.currencyCode,
        basis,
        side,
        ym,
        ...(eaId ? { eaId } : {}),
        entries,
      });
    } catch (error) {
      console.error("Error fetching account summary drilldown:", error);
      res.status(500).json({ message: "Failed to fetch drilldown" });
    }
  });

  // GET /api/ledger/accounts/:id/transactions - Get ledger entries for an account
  // (paginated, server-side filters; format=csv streams the full filtered set)
  app.get("/api/ledger/accounts/:id/transactions", requireComponent("ledger"), requireAccess('staff'), async (req, res) => {
    try {
      const { id } = req.params;

      // Check if account exists
      const account = await storage.ledger.accounts.get(id);
      if (!account) {
        res.status(404).json({ message: "Ledger account not found" });
        return;
      }

      await respondWithTransactions(req, res, { accountId: id }, "account-transactions");
    } catch (error) {
      console.error("Error fetching ledger transactions:", error);
      if (!res.headersSent) {
        res.status(500).json({ message: "Failed to fetch ledger transactions" });
      }
    }
  });
}
