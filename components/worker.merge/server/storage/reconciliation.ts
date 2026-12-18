import { sql } from "drizzle-orm";
import type { Correction, Decision } from "../../shared/draft";
import { employerName, rows, type Collision, type SchemaInfo } from "./merge";

export const cents = (amount: string) => Math.round(Number(amount) * 100);
export const money = (minor: number) => (minor / 100).toFixed(2);

/** Follow adjustments by source AND original entry. Never offset unrelated credits on the account. */
export async function reconcile(c: Collision, schema: SchemaInfo, authorized: boolean) {
  if (!(await schema.has("ledger"))) return;
  const k = c.keptRow,
    r = c.removedRow;
  const hasData = await schema.has("ledger", "data");
  const entries = await rows(sql`
    WITH RECURSIVE linked AS (
      SELECT l.*, l.reference_id AS origin FROM ledger l WHERE l.reference_id IN (${k.id}, ${r.id})
      UNION
      SELECT l.*, b.origin FROM ledger l JOIN linked b ON
        l.reference_id = b.id ${hasData ? sql`OR l.data->>'originalEntryId' = b.id OR l.data->>'reversalOf' = b.id` : sql``}
    ) SELECT l.*, l.amount::text AS amt, to_jsonb(l)->>'statement_ymd' AS period,
      ea.entity_id, ea.entity_type, a.name, to_jsonb(a)->>'currency_code' AS currency
    FROM linked l LEFT JOIN ledger_ea ea ON ea.id = l.ea_id LEFT JOIN ledger_accounts a ON a.id = ea.account_id
    ORDER BY l.id, l.origin`);
  if (!entries.length) return;
  const side = (row: typeof k) => {
    const lines = entries.filter((e) => e.origin === row.id);
    const net = lines.reduce((sum, e) => sum + cents(e.amt), 0);
    return {
      lines,
      net,
      text: [
        `Source ${row.id}`,
        ...lines.map(
          (e) =>
            `${e.id} · ${e.name} · ${e.period} · ${e.charge_plugin} / ${e.reference_type} · ${e.amt} ${e.currency ?? ""}`,
        ),
        `Net ${money(net)}`,
      ].join("\n"),
    };
  };
  const a = side(k),
    b = side(r);
  const decision: Decision = {
    id: `finance:${r.id}`,
    section: "finance",
    title: `${c.ref.rule.label} · ${r.month}/${r.year} · ${await employerName(r.employer_id)} · ${r.benefit_id ?? ""}`,
    keep: a.text,
    remove: b.text,
    options: [],
  };
  const result = {
    decision,
    entries,
    allocations: [] as unknown[],
    correction: undefined as Correction | undefined,
    survivor: k,
    archive: false,
  };
  const refuse = (why: string) => {
    decision.refusal = why;
    return result;
  };
  const wmb = c.ref.table === "trust_wmb";
  const first = entries[0];
  const allocations = result.allocations;
  if (await schema.has("ledger", "statement_ymd")) {
    const seen = new Set<string>();
    for (const e of entries) {
      const key = `${e.ea_id}:${e.period?.slice(0, 7)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const payments =
        await rows(sql`SELECT id,reference_id,amount::text,statement_ymd::text FROM ledger WHERE ea_id=${e.ea_id}
        AND date_trunc('month',statement_ymd)=date_trunc('month',${e.period}::date)
        AND (reference_type='payment' OR charge_plugin='payment-simple-allocation') ORDER BY id`);
      allocations.push(payments);
      const total = payments.reduce((n, p) => n + cents(p.amount), 0);
      decision.title += ` · ${e.name}: ${payments.length} statement allocation(s), ${money(total)} ${e.currency ?? ""} unchanged`;
    }
  }

  const linkedIds = new Set(entries.map((e) => e.id));
  if (
    linkedIds.size !== entries.length ||
    entries.some((e) => {
      const source = e.origin === k.id ? k : r;
      const d = e.data ?? {};
      const owner =
        (e.entity_type === "employer" && e.entity_id === source.employer_id) ||
        (wmb &&
          e.entity_type === "trust_provider" &&
          d.providerId === e.entity_id &&
          d.workerId === source.worker_id &&
          d.benefitId === source.benefit_id &&
          !d.orphanSubscriberWmb);
      return (
        !owner ||
        !e.currency ||
        !e.period ||
        !e.charge_plugin ||
        e.charge_plugin === "payment-simple-allocation" ||
        !Number.isSafeInteger(cents(e.amt)) ||
        (d.workerId && d.workerId !== source.worker_id) ||
        (d.employerId && d.employerId !== source.employer_id) ||
        (d.benefitId && d.benefitId !== source.benefit_id) ||
        (d.benefitYear && Number(d.benefitYear) !== source.year) ||
        (d.benefitMonth && Number(d.benefitMonth) !== source.month) ||
        (d.originalEntryId &&
          !entries.some((base) => base.id === d.originalEntryId && base.origin === e.origin)) ||
        !(
          wmb ? ["wmb", "wmb_adjustment", "worker-merge-adjustment"] : ["hour", "hours", "hour_adjustment"]
        ).includes(e.reference_type)
      );
    })
  )
    return refuse("Ledger attribution is ambiguous or belongs to another owner. No source can be removed.");
  if (wmb && k.source_relation_id !== r.source_relation_id)
    return refuse("Different coverage relationships cannot be treated as duplicate billing.");
  if (
    wmb &&
    entries.some(
      (e) =>
        !["s1-import", "gbhet-legal-benefit", "sitespecific-bao-premium", "worker-merge-adjustment"].includes(
          e.charge_plugin,
        ) ||
        e.data?.allocationId ||
        e.data?.paymentId ||
        e.data?.s1StatementDefer,
    )
  )
    return refuse("Unsupported billing or allocation source. No adjustment will be posted.");
  if (
    wmb &&
    [a, b].some(
      (side) =>
        side.lines.length && !side.lines.some((entry) => entry.reference_type === "wmb" && cents(entry.amt) > 0),
    )
  )
    return refuse("Adjustment without a proven base charge.");
  if (!a.lines.length || !b.lines.length) {
    result.survivor = a.lines.length ? k : r;
    decision.options.push({
      id: "preserve",
      label: `Preserve referenced ${a.lines.length ? "kept" : "duplicate"} source ${result.survivor.id}; no ledger change`,
    });
    return result;
  }
  if (!wmb || !(await schema.has("snapshots")))
    return refuse("Both records have ledger history and cannot be consolidated without a supported archive.");
  result.archive = true;
  const bases = [a, b].map((s) => s.lines.filter((e) => e.reference_type === "wmb" && cents(e.amt) > 0));
  if (
    bases.some((base) => base.length !== 1) ||
    entries.some(
      (e) =>
        e.ea_id !== first.ea_id ||
        e.period !== first.period ||
        (e.charge_plugin !== "worker-merge-adjustment" &&
          (e.charge_plugin !== bases[0][0].charge_plugin ||
            e.charge_plugin_config_id !== bases[0][0].charge_plugin_config_id)),
    ) ||
    a.net < 0 ||
    b.net < 0 ||
    (a.net && b.net && a.net !== b.net) ||
    [
      "s1PluginUuid",
      "s1PluginTypeId",
      "s1AttributionRule",
      "s1Category",
      "policyId",
      "rate",
      "rateEffectiveYmd",
    ].some((field) => bases[0][0].data?.[field] !== bases[1][0].data?.[field]) ||
    bases[0][0].data?.coverageTier !== bases[1][0].data?.coverageTier ||
    bases[0][0].data?.coveredCount !== bases[1][0].data?.coveredCount
  )
    return refuse(
      "Charges do not prove a single matching liability on one account and statement. No automatic correction is safe.",
    );
  if (!a.net || !b.net) {
    result.survivor = b.net ? r : k;
    decision.options.push({
      id: "archive",
      label: `Keep ${result.survivor.id} active; archive offset source with its entries. No further reversal.`,
    });
    return result;
  }
  if (entries.some((e) => e.charge_plugin === "worker-merge-adjustment"))
    return refuse("A previous correction already used this source. No second correction is allowed.");
  if (!authorized) return refuse("Ledger correction requires administrator access and an enabled ledger.");
  result.correction = {
    source: r.id,
    entries: b.lines.map((e) => e.id),
    eaId: first.ea_id,
    amount: money(-b.net),
    statement: first.period,
    currency: first.currency,
  };
  decision.options.push({
    id: "reverse",
    label: `Confirm double billing: post ${money(-b.net)} ${first.currency} to ${first.name} (${first.ea_id}) on ${first.period}; archive duplicate source. Payment allocations unchanged.`,
  });
  return result;
}
