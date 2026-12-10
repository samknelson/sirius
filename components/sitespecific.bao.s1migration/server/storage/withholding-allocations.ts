import { sql, type SQL } from "drizzle-orm";
import { getClient, runInTransaction } from "../../../../server/storage/transaction-context";
import { storage } from "../../../../server/storage/database";
import { s1ImportedUpload } from "../../../sitespecific.bao/shared/s1-imported-upload";
import { migratedUploadHandedOff } from "../plugins/system/oneoff/plugins/s1-migration/employer-wizards";

// Migration-only SQL for the S1 withheld-amounts loader. CLI-only; no route.
const WIZARD_ENTITY = "s1_employer_wizard";
const WIZARD_LOADER = "s1-employer-wizards";
const ORIGINAL_SOURCE_TYPE = "sirius_smf_feed_ehrs";

async function rows<T>(query: SQL): Promise<T[]> {
  return (await getClient().execute(query) as unknown as { rows: T[] }).rows;
}
const inList = (values: readonly (string | number)[]) => sql.join(values.map(v => sql`${v}`), sql`, `);

export interface StagedNode { nid: number; bundle: string; title: string | null; fields: Record<string, unknown> }
export interface StagedFeed { nid: number; type: string | null; status: string | null }
export interface MigratedMainWizard {
  id: string; feedNid: number; employerId: string; year: number; month: number;
}
/** A migrated payment S1 marked allocated, with its migrated worker credits. */
export interface PaymentEvidence {
  paymentId: string;
  s1Nid: number | null;
  employerId: string;
  amountCents: number;
  /** America/Los_Angeles YYYY-MM-DD calendar date from COALESCE(date_received, date_cleared), or null when both are null. */
  paidOn: string | null;
  /** S2 worker id → credited cents (positive), from s1-import entries referencing the payment. */
  workers: Map<string, number>;
  /** Entries whose participant does not resolve to exactly one worker. */
  unresolvedWorkerEntries: number;
  /** Wizards (other than any given one) whose allocations this payment already holds. */
  consumingWizards: Set<string>;
}

/** One worker's desired allocation row on a wizard. */
export interface DesiredRow {
  workerId: string; workerEaId: string; amount: string; parentNid: number; workerNid: number;
}
export interface MonthPlan {
  parentNid: number;
  wizard: MigratedMainWizard;
  rows: DesiredRow[];
  consumedByPaymentId: string | null;
}
export type MonthOutcome =
  | { kind: "handed_off" }
  | { kind: "consumed_kept"; differs: boolean }
  | { kind: "wizard_gone" }
  | { kind: "written"; created: number; updated: number; unchanged: number; deleted: number; consumedSet: boolean };

const toCents = (v: string): number => {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(v.trim());
  if (!m) throw new Error("amount_unparsable");
  const c = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
  return m[1] === "-" ? -c : c;
};

export const s1WithholdingAllocations = {
  async prerequisites() {
    const [state] = await rows<{ ready: boolean }>(sql`
      SELECT to_regclass('s1_staging.records') IS NOT NULL
         AND to_regclass('s1_staging.id_map') IS NOT NULL
         AND to_regclass('public.sitespecific_bao_withholding_allocations') IS NOT NULL
         AND to_regclass('public.wizard_employer_monthly') IS NOT NULL AS ready`);
    if (!state?.ready) {
      throw new Error("Withheld amounts require staging, id_map, monthly wizards and the BAO withholding table.");
    }
  },

  /** smf:ehrs parents carrying an `allocate` block, plus worker merge logs. */
  async sourceNodes(): Promise<{ parents: StagedNode[]; mergeLogs: StagedNode[] }> {
    const parents = await rows<StagedNode>(sql`
      SELECT nid, bundle, NULL::text AS title, jsonb_build_object(
        'field_sirius_category', fields->'field_sirius_category',
        'field_sirius_notes', fields->'field_sirius_notes',
        'field_sirius_log_handler', fields->'field_sirius_log_handler',
        'field_sirius_json', fields->'field_sirius_json') AS fields
      FROM s1_staging.records WHERE bundle = 'sirius_log'
        AND jsonb_path_exists(fields, '$.field_sirius_category.** ? (@ == "smf:ehrs")')
        AND (position('allocate' in (fields->'field_sirius_json')::text) > 0
          OR nid IN (SELECT (data->'s1'->>'parentNid')::bigint FROM sitespecific_bao_withholding_allocations
                     WHERE data->'s1'->>'parentNid' ~ '^[0-9]+$'))
      ORDER BY nid`);
    const fieldText = (key: string) => sql`COALESCE(
      fields->${key}->0->>'value', fields->${key}->>0, fields->${key}->>'value', fields->>${key})`;
    const norm = (v: SQL) => sql`lower(regexp_replace(btrim(${v}), '\\s+', ' ', 'g'))`;
    const mergeLogs = await rows<StagedNode>(sql`
      SELECT nid, bundle, NULL::text AS title, jsonb_build_object(
        'field_sirius_log_category', fields->'field_sirius_log_category',
        'field_sirius_category', fields->'field_sirius_category',
        'field_sirius_log_type', fields->'field_sirius_log_type',
        'field_sirius_type', fields->'field_sirius_type',
        'field_sirius_log_handler', fields->'field_sirius_log_handler',
        'field_sirius_json', fields->'field_sirius_json') AS fields
      FROM s1_staging.records WHERE bundle = 'sirius_log'
        AND ${norm(sql`COALESCE(${fieldText("field_sirius_log_category")}, ${fieldText("field_sirius_category")})`)} = 'sirius_worker'
        AND ${norm(sql`COALESCE(${fieldText("field_sirius_log_type")}, ${fieldText("field_sirius_type")})`)} = 'merge'
      ORDER BY nid`);
    const fix = (n: StagedNode) => ({ ...n, nid: Number(n.nid) });
    return { parents: parents.map(fix), mergeLogs: mergeLogs.map(fix) };
  },

  async feeds(nids: number[]): Promise<Map<number, StagedFeed>> {
    const out = new Map<number, StagedFeed>();
    for (let i = 0; i < nids.length; i += 1000) {
      const page = nids.slice(i, i + 1000);
      if (!page.length) continue;
      for (const r of await rows<{ nid: string; type: string | null; status: string | null }>(sql`
        SELECT nid,
          COALESCE(fields->'field_sirius_type'->0->>'value', fields->'field_sirius_type'->>0,
                   fields->'field_sirius_type'->>'value', fields->>'field_sirius_type') AS type,
          COALESCE(fields->'field_sirius_feed_status'->0->>'value', fields->'field_sirius_feed_status'->>0,
                   fields->'field_sirius_feed_status'->>'value', fields->>'field_sirius_feed_status') AS status
        FROM s1_staging.records WHERE bundle = 'sirius_feed' AND nid IN (${inList(page)})`)) {
        out.set(Number(r.nid), { nid: Number(r.nid), type: r.type, status: r.status });
      }
    }
    return out;
  },

  /** Migrated main-upload wizards by feed nid (mapping + matching provenance). */
  async mainWizards(): Promise<Map<number, MigratedMainWizard>> {
    const found = await rows<{ s1_id: string; id: string; data: unknown; employer_id: string; year: number; month: number }>(sql`
      SELECT m.s1_id, w.id, w.data, wm.employer_id, wm.year, wm.month
      FROM s1_staging.id_map m JOIN wizards w ON w.id = m.s2_id
      JOIN wizard_employer_monthly wm ON wm.wizard_id = w.id
      WHERE m.entity = ${WIZARD_ENTITY} AND m.loader = ${WIZARD_LOADER} AND NOT m.stub
        AND w.type = 'bao_monthly_hours'`);
    const out = new Map<number, MigratedMainWizard>();
    for (const r of found) {
      const p = s1ImportedUpload(r.data);
      const feedNid = Number(r.s1_id);
      if (!p || p.feedNid !== feedNid || p.sourceType !== ORIGINAL_SOURCE_TYPE) continue;
      out.set(feedNid, { id: r.id, feedNid, employerId: r.employer_id, year: Number(r.year), month: Number(r.month) });
    }
    return out;
  },

  /** Live, non-stub worker mappings: S1 worker nid → S2 worker id. */
  async workerMappings(): Promise<Map<number, string>> {
    const found = await rows<{ s1_id: string; id: string }>(sql`
      SELECT m.s1_id, w.id FROM s1_staging.id_map m JOIN workers w ON w.id = m.s2_id
      WHERE m.entity = 'worker' AND NOT m.stub`);
    return new Map(found.map(r => [Number(r.s1_id), r.id]));
  },

  /**
   * Event Center employers (operator ruling 2026-12-09: only Event Center
   * employers do contribution withholding; Hospitality `allocate` blocks hold
   * employer-side hourly contributions). Fails closed if the Event Center
   * industry option does not exist so a misconfigured DB cannot wipe rows.
   */
  async eventCenterEmployers(): Promise<{ byEmployerId: Set<string>; byEmployerNid: Set<number> }> {
    const industries = await rows<{ id: string }>(sql`
      SELECT id FROM options_industries WHERE lower(btrim(name)) = 'event center'`);
    if (!industries.length) {
      throw new Error("Event Center industry option is missing from options_industries; cannot scope withholding allocations.");
    }
    const found = await rows<{ id: string; s1_id: string | null }>(sql`
      SELECT e.id, m.s1_id
      FROM employers e
      JOIN options_industries i ON i.id = e.industry_id
      LEFT JOIN s1_staging.id_map m
        ON m.entity = 'employer' AND m.s2_id = e.id AND NOT m.stub
      WHERE lower(btrim(i.name)) = 'event center'`);
    const byEmployerId = new Set<string>();
    const byEmployerNid = new Set<number>();
    for (const r of found) {
      byEmployerId.add(r.id);
      if (r.s1_id != null && /^\d+$/.test(r.s1_id)) byEmployerNid.add(Number(r.s1_id));
    }
    return { byEmployerId, byEmployerNid };
  },

  /** Every migrated payment S1 marked allocated, with its migrated worker credits. */
  async paymentEvidence(): Promise<PaymentEvidence[]> {
    const payments = await rows<{ id: string; amount: string; employer_id: string; s1_nid: string | null; paid_on: string | null }>(sql`
      SELECT p.id, p.amount::text AS amount, ea.entity_id AS employer_id, p.details->>'s1Nid' AS s1_nid,
        to_char(COALESCE(p.date_received, p.date_cleared), 'YYYY-MM-DD') AS paid_on
      FROM ledger_payments p JOIN ledger_ea ea ON ea.id = p.ledger_ea_id
      WHERE p.details->>'source' = 's1-migration' AND p.details->>'s1LedgerAllocated' = 'Yes'
        AND ea.entity_type = 'employer'`);
    const byId = new Map<string, PaymentEvidence>(payments.map(p => [p.id, {
      paymentId: p.id,
      s1Nid: p.s1_nid != null && /^\d+$/.test(p.s1_nid) ? Number(p.s1_nid) : null,
      employerId: p.employer_id, amountCents: toCents(p.amount),
      paidOn: p.paid_on ?? null,
      workers: new Map(), unresolvedWorkerEntries: 0, consumingWizards: new Set(),
    }]));
    if (!byId.size) return [];
    const entries = await rows<{ payment_id: string; amount: string; entity_type: string; worker_ids: string[] | null }>(sql`
      SELECT l.reference_id AS payment_id, l.amount::text AS amount, ea.entity_type,
        CASE WHEN ea.entity_type = 'worker' THEN ARRAY[ea.entity_id]::text[]
             WHEN ea.entity_type = 'contact' THEN (SELECT array_agg(w.id::text) FROM workers w WHERE w.contact_id = ea.entity_id)
             ELSE NULL END AS worker_ids
      FROM ledger l JOIN ledger_ea ea ON ea.id = l.ea_id
      JOIN ledger_payments p ON p.id = l.reference_id
      WHERE l.charge_plugin = 's1-import' AND l.reference_type = 'payment'
        AND p.details->>'source' = 's1-migration' AND p.details->>'s1LedgerAllocated' = 'Yes'
        AND ea.entity_type IN ('worker', 'contact')`);
    for (const e of entries) {
      const ev = byId.get(e.payment_id);
      if (!ev) continue;
      if (!e.worker_ids || e.worker_ids.length !== 1) { ev.unresolvedWorkerEntries++; continue; }
      const w = e.worker_ids[0];
      ev.workers.set(w, (ev.workers.get(w) ?? 0) - toCents(e.amount));
    }
    const held = await rows<{ payment_id: string; wizard_id: string }>(sql`
      SELECT DISTINCT consumed_by_payment_id AS payment_id, wizard_id
      FROM sitespecific_bao_withholding_allocations WHERE consumed_by_payment_id IS NOT NULL`);
    for (const h of held) byId.get(h.payment_id)?.consumingWizards.add(h.wizard_id);
    return [...byId.values()];
  },

  /** Existing worker EA on the account, or created (never in dry run). */
  async workerEa(workerId: string, accountId: string, dryRun: boolean): Promise<string | null> {
    if (dryRun) {
      const [ea] = await rows<{ id: string }>(sql`
        SELECT id FROM ledger_ea WHERE entity_type = 'worker' AND entity_id = ${workerId}
          AND account_id = ${accountId} LIMIT 1`);
      return ea?.id ?? null;
    }
    const ea = await storage.ledger.ea.getOrCreate("worker", workerId, accountId);
    if (!ea?.id || ea.entityType !== "worker" || ea.entityId !== workerId || ea.accountId !== accountId) {
      throw new Error("worker_ea_mismatch");
    }
    return ea.id;
  },

  /**
   * Converge one month's allocation rows on its migrated wizard, under the
   * wizard row lock and the same per-upload advisory lock withholding
   * storage uses. After handoff nothing is written; a wizard already
   * consumed by any payment is never changed. Verified in the same
   * transaction.
   */
  async reconcileMonth(plan: MonthPlan, dryRun: boolean): Promise<MonthOutcome> {
    return runInTransaction(async () => {
      const client = getClient();
      await client.execute(sql`SET LOCAL lock_timeout = '10s'`);
      await client.execute(sql`SET LOCAL statement_timeout = '60s'`);
      const wizardId = plan.wizard.id;
      const [wizard] = await rows<{ id: string; status: string; data: unknown }>(sql`
        SELECT id, status, data FROM wizards WHERE id = ${wizardId} AND type = 'bao_monthly_hours' FOR UPDATE`);
      if (!wizard || s1ImportedUpload(wizard.data)?.feedNid !== plan.wizard.feedNid) return { kind: "wizard_gone" };
      if (await migratedUploadHandedOff(wizard, plan.wizard.feedNid)) return { kind: "handed_off" };
      await client.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`bao_withholding:${wizardId}`}, 0))`);
      type Row = { id: string; worker_id: string; worker_ea_id: string; amount: string; employer_id: string;
        year: number; month: number; consumed_by_payment_id: string | null; data: any };
      const read = () => rows<Row>(sql`
        SELECT id, worker_id, worker_ea_id, amount::text AS amount, employer_id, year, month,
          consumed_by_payment_id, data
        FROM sitespecific_bao_withholding_allocations WHERE wizard_id = ${wizardId}`);
      const existing = await read();
      const desired = new Map(plan.rows.map(r => [r.workerId, r]));
      const same = (e: Row, d: DesiredRow) =>
        e.worker_ea_id === d.workerEaId && toCents(e.amount) === toCents(d.amount) &&
        e.employer_id === plan.wizard.employerId && Number(e.year) === plan.wizard.year &&
        Number(e.month) === plan.wizard.month &&
        Number(e.data?.s1?.parentNid) === d.parentNid && Number(e.data?.s1?.workerNid) === d.workerNid;
      if (existing.some(e => e.consumed_by_payment_id)) {
        // A consumed upload is never changed, whatever S1 says now.
        const differs = existing.length !== desired.size ||
          existing.some(e => !desired.has(e.worker_id) || !same(e, desired.get(e.worker_id)!)) ||
          existing.some(e => e.consumed_by_payment_id !== plan.consumedByPaymentId);
        return { kind: "consumed_kept", differs };
      }
      let created = 0, updated = 0, unchanged = 0, deleted = 0;
      const byWorker = new Map(existing.map(e => [e.worker_id, e]));
      for (const d of plan.rows) {
        const e = byWorker.get(d.workerId);
        if (e && same(e, d)) { unchanged++; continue; }
        if (e) updated++; else created++;
        if (dryRun) continue;
        const data = JSON.stringify({ s1: { parentNid: d.parentNid, workerNid: d.workerNid } });
        if (e) {
          await client.execute(sql`
            UPDATE sitespecific_bao_withholding_allocations SET worker_ea_id = ${d.workerEaId},
              amount = ${d.amount}, employer_id = ${plan.wizard.employerId}, year = ${plan.wizard.year},
              month = ${plan.wizard.month}, data = ${data}::jsonb
            WHERE id = ${e.id} AND consumed_by_payment_id IS NULL`);
        } else {
          await client.execute(sql`
            INSERT INTO sitespecific_bao_withholding_allocations
              (wizard_id, employer_id, year, month, worker_id, worker_ea_id, amount, data)
            VALUES (${wizardId}, ${plan.wizard.employerId}, ${plan.wizard.year}, ${plan.wizard.month},
              ${d.workerId}, ${d.workerEaId}, ${d.amount}, ${data}::jsonb)`);
        }
      }
      for (const e of existing) {
        if (desired.has(e.worker_id)) continue;
        deleted++;
        if (!dryRun) {
          await client.execute(sql`
            DELETE FROM sitespecific_bao_withholding_allocations
            WHERE id = ${e.id} AND consumed_by_payment_id IS NULL`);
        }
      }
      const consumedSet = plan.consumedByPaymentId != null && plan.rows.length > 0;
      if (!dryRun) {
        if (consumedSet) {
          await client.execute(sql`
            UPDATE sitespecific_bao_withholding_allocations SET consumed_by_payment_id = ${plan.consumedByPaymentId}
            WHERE wizard_id = ${wizardId} AND consumed_by_payment_id IS NULL`);
        }
        const after = await read();
        const ok = after.length === desired.size && after.every(a => {
          const d = desired.get(a.worker_id);
          return !!d && same(a, d) && a.consumed_by_payment_id === (consumedSet ? plan.consumedByPaymentId : null);
        });
        if (!ok) throw new Error("destination_verification_failed");
      }
      return { kind: "written", created, updated, unchanged, deleted, consumedSet };
    });
  },

  /** S1 parent nid → wizards holding rows an earlier run wrote for it. */
  async loaderRowsByParent(): Promise<Map<number, string[]>> {
    const found = await rows<{ parent: string; wizard_id: string }>(sql`
      SELECT DISTINCT data->'s1'->>'parentNid' AS parent, wizard_id FROM sitespecific_bao_withholding_allocations
      WHERE data->'s1'->>'parentNid' ~ '^[0-9]+$'`);
    const out = new Map<number, string[]>();
    for (const r of found) out.set(Number(r.parent), [...(out.get(Number(r.parent)) ?? []), r.wizard_id]);
    return out;
  },

  /** Loader-written rows whose S1 parent no longer carries an allocation (kept; report-only). */
  async orphanedRowCount(liveParents: Set<number>): Promise<number> {
    const found = await rows<{ parent: string }>(sql`
      SELECT DISTINCT data->'s1'->>'parentNid' AS parent FROM sitespecific_bao_withholding_allocations
      WHERE data->'s1'->>'parentNid' IS NOT NULL`);
    return found.filter(r => !liveParents.has(Number(r.parent))).length;
  },
};
