import { createHash } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import { isComponentEnabledSync } from "../../../../server/services/component/cache";
import { validateSSN } from "../../../../shared/utils/ssn";
import { ALTERNATE_TAX_ID } from "../../../../shared/utils/worker-tax-identity";
import { isSystemWorkerIdType } from "../../../../shared/worker-identity";
import type { Choices, Correction, Decision } from "../../shared/draft";
import { ident, rows, employerName, WorkerMergeError, type Inventory, type SchemaInfo } from "./merge";
import { reconcile } from "./reconciliation";

export const digest = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
export interface Proposal {
  actor: string;
  choices: Choices;
  sourceHash?: string;
}
const owners: Record<string, string> = {
  worker_dispatch_status: "dispatch",
  worker_edls: "edls",
  worker_dispatch_asi: "dispatch.asi",
  worker_dispatch_department: "dispatch",
  worker_dispatch_dnc: "dispatch.dnc",
  worker_dispatch_hfe: "dispatch.hfe",
  worker_steward_assignments: "worker.steward",
  sitespecific_t631_job_interviews: "sitespecific.t631.interviews",
  dispatch_job_fore: "dispatch.fore",
  grievance_workers: "grievance",
  btu_territory_workers: "sitespecific.btu",
  dispatch_job_employer_contacts: "dispatch",
  grievances: "grievance",
  facilities: "facility",
  worker_skills: "worker.skills",
  worker_ratings: "worker.ratings",
  worker_tos: "worker.tos",
  dispatches: "dispatch",
  worker_relations: "worker.relations",
  worker_trust_elections: "trust.elections",
  trust_wmb: "trust.benefits",
  trust_wmb_events: "trust.benefits",
  sitespecific_bao_cobra_cases: "sitespecific.bao",
  trust_provider_contacts: "trust.providers",
};
const ordinary = new Set([
  "worker_hours",
  "worker_skills",
  "worker_ratings",
  "worker_tos",
  "dispatches",
  "worker_msh",
  "trust_wmb",
  "trust_wmb_events",
  "worker_ids",
  "worker_dispatch_status",
  "worker_edls",
  "worker_dispatch_asi",
  "worker_dispatch_department",
  "worker_dispatch_dnc",
  "worker_dispatch_hfe",
  "worker_steward_assignments",
  "sitespecific_t631_job_interviews",
  "dispatch_job_fore",
  "grievance_workers",
  "btu_territory_workers",
]);
export const stagedTable = (table: string) => ordinary.has(table);
const option = (id: string, label: string) => ({ id, label });
const chooseSide = [
  option("keep", "Keep kept record; remove duplicate copy"),
  option("remove", "Keep duplicate record; remove kept copy"),
];
const describe = (r: Record<string, any>) =>
  Object.keys(r)
    .filter(
      (k) =>
        !["data", "worker_id", "contact_id", "__ctid", "comm_ids"].includes(k) &&
        r[k] != null &&
        typeof r[k] !== "object",
    )
    .map((k) => `${k.replaceAll("_", " ")}: ${r[k]}`)
    .join(" · ");

/** Recompile a closed menu of choices from live rows. Nothing supplied by the browser becomes a table, column, row ID or amount. */
export async function resolve(inv: Inventory, schema: SchemaInfo, proposal: Proposal) {
  const { keep, remove } = inv;
  const permissions = new Set(
    (
      await rows(sql`SELECT p.permission_key FROM users u JOIN user_roles ur ON ur.user_id=u.id
    JOIN role_permissions p ON p.role_id=ur.role_id JOIN roles ro ON ro.id=ur.role_id WHERE u.id=${proposal.actor} AND u.is_active`)
    ).map((x) => x.permission_key),
  );
  if (!permissions.has("worker.merge") || !permissions.has("staff") || !isComponentEnabledSync("worker.merge"))
    throw new WorkerMergeError("Staff and worker merge access required.", 403);
  const admin = permissions.has("admin");
  const ssn = permissions.has("workers.ssn");
  const decisions: Decision[] = [],
    corrections: Correction[] = [],
    effects: SQL[] = [],
    archives: unknown[] = [];
  const relationReplacements = new Map<string, string>();
  const chosen: Choices = Object.create(null);
  const evidence: unknown[] = [];
  const dispatches: {
    dispatchId: string;
    workerId: string;
    jobId: string;
    status: string;
    previousStatus: string;
  }[] = [];
  const selectedLogin = { id: "" };
  let copySsn = false,
    copySirius = false;
  const ask = (table: string, d: Decision) => {
    if (owners[table] && !isComponentEnabledSync(owners[table])) d.refusal = "Required feature is disabled.";
    if (!d.options.length && !d.refusal)
      d.refusal = "This operation requires additional access or a supported resolution.";
    if (d.refusal) d.options = [];
    decisions.push(d);
    const answer = proposal.choices[d.id];
    const opt = d.options.find((x) => x.id === answer?.option);
    if (!opt) return;
    const value = answer.value ?? "";
    if (opt.input === "number" && (!/^\d+(\.\d+)?$/.test(value) || !Number.isFinite(+value)))
      throw new WorkerMergeError("Choose valid non-negative hours.");
    if (
      opt.input === "date" &&
      (!/^\d{4}-\d\d-\d\d$/.test(value) ||
        !Number.isFinite(Date.parse(value)) ||
        new Date(value).toISOString().slice(0, 10) !== value ||
        (opt.min && value < opt.min) ||
        (opt.max && value > opt.max))
    )
      throw new WorkerMergeError("Choose a valid date within the displayed range.");
    chosen[d.id] = opt.input ? { option: opt.id, value } : { option: opt.id };
    d.outcome = opt.label + (opt.input ? `: ${value}` : "");
    return opt.id;
  };
  const drop = async (table: string, row: any, reason: string) => {
    if (inv.drops.some((d) => d.table === table && d.row.id === row.id))
      throw new WorkerMergeError("Overlapping resolutions require separate review.");
    const [record] = await rows(
      sql`SELECT t.ctid::text AS tid,to_jsonb(t.*) AS content FROM ${ident(table)} t WHERE id=${row.id}`,
    );
    if (!record) throw new WorkerMergeError("A source changed. Refresh the draft.");
    inv.drops.push({ table, ctid: record.tid, row: record.content, reason });
  };
  inv.notices = inv.notices.filter(
    (n) => !["login-move", "login-disable", "clear-identifiers", "drops"].includes(n.code),
  );
  inv.warnings = inv.warnings.filter((n) => !["duplicate-relations", "different-ssn"].includes(n.code));
  if (remove.ssn && remove.ssn !== keep.ssn) {
    copySsn =
      ask("workers", {
        id: "ssn",
        section: "identity",
        title: "Social Security number — confirm the same person",
        keep: keep.ssn ? "On file • different" : "Missing",
        remove: "On file",
        options: ssn
          ? [
              ...(validateSSN(remove.ssn).valid ? [option("remove", "Transfer duplicate SSN")] : []),
              option("keep", keep.ssn ? "Retain kept SSN" : "Leave SSN unset"),
            ]
          : [],
        refusal: ssn ? undefined : "SSN permission required.",
      }) === "remove";
  }
  if (remove.sirius_id)
    copySirius =
      ask("workers", {
        id: "sirius",
        section: "identity",
        title: "Sirius ID",
        keep: keep.sirius_id ?? "None",
        remove: remove.sirius_id,
        options: [option("keep", "Retain kept ID"), option("remove", "Transfer duplicate ID")],
      }) === "remove";
  if (inv.keepLogins.length || inv.removeLogins.length) {
    const conflicts = await rows(sql`SELECT u.id FROM users u JOIN auth_identities ai ON ai.user_id=u.id
      WHERE (u.data->>'migratedWorkerId'=${keep.id} AND ai.metadata->>'workerId'=${remove.id}) OR
        (u.data->>'migratedWorkerId'=${remove.id} AND ai.metadata->>'workerId'=${keep.id}) OR
        (ai.metadata->>'workerId'=${keep.id} AND EXISTS (SELECT 1 FROM auth_identities other WHERE other.user_id=u.id AND other.metadata->>'workerId'=${remove.id}))`);
    if (conflicts.length)
      inv.blocks.push({
        code: "ambiguous-login",
        message: "One sign-in has conflicting links to both workers. Reconcile that account before merging.",
      });
  }
  if (inv.removeLogins.length) {
    const all = [...inv.keepLogins, ...inv.removeLogins];
    const unsafe =
      await rows(sql`SELECT 1 FROM users u WHERE u.id=ANY(${sql.param(all.map((l) => l.userId))}::varchar[]) AND (
      EXISTS(SELECT 1 FROM user_roles ur JOIN role_permissions p ON p.role_id=ur.role_id WHERE ur.user_id=u.id AND p.permission_key IN ('staff','admin')) OR
      u.data->>'migratedWorkerId' NOT IN (${keep.id},${remove.id}) OR EXISTS(SELECT 1 FROM auth_identities ai WHERE ai.user_id=u.id AND ai.metadata->>'workerId' NOT IN (${keep.id},${remove.id})))`);
    if (unsafe.length)
      inv.blocks.push({
        code: "privileged-login",
        message: "A linked login is privileged or also linked to another worker. It cannot be reassigned.",
      });
    const names = (l: typeof all) =>
      l.map((x) => `${x.email ?? x.userId} (${x.via}, ${x.isActive ? "active" : "inactive"})`).join(", ") ||
      "None";
    selectedLogin.id =
      ask("users", {
        id: "login",
        section: "identity",
        title: "Linked sign-in — disable other linked logins",
        keep: names(inv.keepLogins),
        remove: names(inv.removeLogins),
        options:
          admin && all.length <= 2 && !all.some((l) => l.userId === proposal.actor) && !unsafe.length
            ? [
                ...all.filter((l) => l.isActive).map((l) => option(l.userId, `Retain ${l.email ?? l.userId}`)),
                ...(inv.keepLogins.length
                  ? []
                  : [option("disable", "Keep no active login; disable duplicate sign-in")]),
              ]
            : [],
        refusal: !admin ? "Login changes require administrator access." : undefined,
      }) ?? "";
  }
  for (const c of inv.collisions) {
    const t = c.ref.table,
      k = c.keptRow,
      r = c.removedRow;
    const id = `${t}:${r.id}:${k.id}`;
    const sensitive = t === "worker_ids" && (isSystemWorkerIdType(k.type_id) || k.type_id === ALTERNATE_TAX_ID);
    const d: Decision = {
      id,
      section: t === "worker_ids" ? "identity" : "employment",
      title: c.ref.rule.label + (r.employer_id ? ` · ${await employerName(r.employer_id)}` : ""),
      keep: sensitive ? "System identifier on file" : describe(k),
      remove: sensitive ? "Different system identifier" : describe(r),
      options: [...chooseSide],
    };
    if (!k.id || !r.id) d.refusal = "The collision has no stable record keys.";
    if (
      !admin &&
      [
        "worker_dispatch_status",
        "worker_edls",
        "worker_dispatch_asi",
        "worker_dispatch_department",
        "worker_dispatch_dnc",
        "worker_dispatch_hfe",
        "worker_steward_assignments",
        "sitespecific_t631_job_interviews",
        "dispatch_job_fore",
        "grievance_workers",
        "btu_territory_workers",
      ].includes(t)
    )
      d.refusal = "Administrator access required.";
    if (sensitive) d.title += ` · ${k.type_id}`;
    if (sensitive && !ssn) d.refusal = "SSN permission required.";
    if (t === "worker_hours" && (await schema.has("ledger"))) {
      const composite = (x: typeof k) => `${x.worker_id}:${x.employer_id}:${x.year}:${x.month}`;
      const indirect = await rows(
        sql`SELECT * FROM ledger WHERE reference_id IN (${composite(k)},${composite(r)}) ORDER BY id`,
      );
      if (indirect.length) {
        evidence.push(indirect);
        ask(t, {
          ...d,
          section: "finance",
          refusal: "Composite monthly billing cannot be attributed safely to a single hours row.",
        });
        continue;
      }
    }
    if (["worker_hours", "trust_wmb"].includes(t)) {
      const fin = await reconcile(c, schema, admin && isComponentEnabledSync("ledger"));
      if (fin) {
        evidence.push(fin.entries, fin.allocations);
        for (const e of fin.entries) if (!inv.employerIds.includes(e.entity_id)) inv.employerIds.push(e.entity_id);
        if (t === "worker_hours" && !c.identical)
          fin.decision.refusal = "Differing billed hours require a charge recalculation and cannot be dropped.";
        fin.decision.keep = describe(k) + "\n" + fin.decision.keep;
        fin.decision.remove = describe(r) + "\n" + fin.decision.remove;
        if (ask(t, fin.decision)) {
          if (fin.correction) corrections.push(fin.correction);
          if (fin.archive)
            archives.push({
              kept: k,
              duplicate: r,
              active: fin.survivor.id,
              entries: fin.entries.map((e) => e.id),
            });
          await drop(t, fin.survivor === k ? r : k, fin.decision.outcome!);
        }
        continue;
      }
    }
    if (c.identical && c.ref.rule.collision === "identical-drop") {
      await drop(t, r, `${d.title}: remove identical duplicate.`);
      continue;
    }
    if (t === "worker_hours")
      for (const side of ["keep", "remove"])
        d.options.push({
          ...option(
            `edit-${side}`,
            `Retain ${side === "keep" ? "kept" : "duplicate"} row, remove other and set hours`,
          ),
          input: "number",
          min: "0",
        });
    if (t === "worker_tos")
      for (const row of [k, r])
        d.options.push({
          ...option(`end:${row.id}`, `Close ${row === k ? "kept" : "duplicate"} absence`),
          input: "date",
          min: row.start_date?.slice(0, 10),
        });
    if (t === "dispatches") {
      // Accepted assignments have a lifecycle, not a disposable duplicate row.
      d.options = [];
      if (!admin) d.refusal = "Dispatch changes require administrator access.";
      else if (isComponentEnabledSync("dispatch")) {
        const { storage } = await import("../../../../server/storage");
        for (const row of [k, r])
          for (const status of ["layoff", "resigned", "declined", "notified", "pending"] as const) {
            if ((await storage.dispatches.setStatusPossible(row.id, status)).possible)
              d.options.push(
                option(`${status}:${row.id}`, `Set ${row === k ? "kept" : "duplicate"} dispatch to ${status}`),
              );
          }
      }
    }
    const op = ask(t, d);
    if (!op) continue;
    if (op.includes(":")) {
      const [status, row] = op.split(":");
      if (t === "dispatches")
        dispatches.push({
          dispatchId: row,
          workerId: keep.id,
          jobId: (row === r.id ? r : k).job_id,
          status,
          previousStatus: "accepted",
        });
      effects.push(
        t === "worker_tos"
          ? sql`UPDATE ${ident("worker_tos")} SET end_date=${chosen[id].value} WHERE id=${row}`
          : sql`UPDATE ${ident("dispatches")} SET status=${status} WHERE id=${row}`,
      );
    } else {
      const survivor = op.endsWith("keep") ? k : r;
      await drop(t, survivor === k ? r : k, `${d.title}: ${d.outcome}`);
      if (op.startsWith("edit-"))
        effects.push(sql`UPDATE worker_hours SET hours=${chosen[id].value} WHERE id=${survivor.id}`);
    }
  }
  const handled = new Set<string>();
  const electionEdits = new Set<string>();
  for (const block of inv.blocks) {
    const b = block.blocker,
      t = block.table!;
    if (b?.kind === "active-election-conflict") {
      handled.add(block.code);
      const show = (e: typeof b.keep) =>
        `${e.employerName ?? ""} · ${e.startYmd} – ${e.endYmd ?? "open"} · ${e.benefits.map((x) => x.name).join(", ")}`;
      const id = `election:${b.keep.id}:${b.remove.id}`;
      const d: Decision = {
        id,
        section: "employment",
        title: `Active elections: ${b.sharedBenefitNames.join(", ")}`,
        keep: show(b.keep),
        remove: show(b.remove),
        options: [],
      };
      for (const e of [b.keep, b.remove]) {
        const side = e === b.keep ? "kept" : "duplicate";
        const plus = (date: string, n: number) =>
          new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
        const min = plus(e.startYmd, 1),
          max = plus(b.todayYmd, -1);
        if (min <= max)
          d.options.push({ ...option(`end:${e.id}`, `End ${side} election`), input: "date", min, max });
        if (e.benefits.some((x) => !x.conflicting))
          d.options.push(option(`prune:${e.id}`, `Remove conflicting benefits from ${side} election`));
        d.options.push(option(`delete:${e.id}`, `Delete ${side} election`));
      }
      const op = ask(t, d);
      if (!op) continue;
      const [action, row] = op.split(":");
      if (electionEdits.has(row)) throw new WorkerMergeError("Choose a single change per election.");
      electionEdits.add(row);
      if (
        action === "prune" &&
        (await schema.has("options_trust_benefit_type")) &&
        (await schema.has("trust_benefits", "benefit_type"))
      ) {
        const retained = (row === b.keep.id ? b.keep : b.remove).benefits
          .filter((x) => !x.conflicting)
          .map((x) => x.id);
        const invalid =
          await rows(sql`SELECT bt.name FROM ${ident("trust_benefits")} b JOIN ${ident("options_trust_benefit_type")} bt ON bt.id=b.benefit_type
          WHERE b.id=ANY(${sql.param(retained)}::varchar[]) AND bt.data->'onlyOne'='true'::jsonb GROUP BY bt.id HAVING count(*)>1`);
        if (invalid.length)
          inv.blocks.push({ code: "single-benefit", message: `Only one ${invalid[0].name} benefit can remain.` });
      }
      if (action === "delete") await drop(t, { id: row }, d.outcome!);
      else if (action === "end")
        effects.push(
          sql`UPDATE ${ident("worker_trust_elections")} SET end_ymd=${chosen[id].value} WHERE id=${row}`,
        );
      else
        effects.push(
          sql`UPDATE ${ident("worker_trust_elections")} SET benefit_ids=ARRAY(SELECT item FROM unnest(benefit_ids) item WHERE item<>ALL(${sql.param(b.sharedBenefitIds)}::varchar[])) WHERE id=${row}`,
        );
    } else if (b?.kind === "self-relation" || b?.kind === "self-cobra") {
      handled.add(block.code);
      for (const rec of b.records) {
        const d: Decision = {
          id: `${t}:${rec.id}`,
          section: "employment",
          title: b.kind === "self-relation" ? "Prevent self-relationship" : "Prevent self-referencing COBRA case",
          keep: "Would reference itself",
          remove: describe(rec),
          options: b.kind === "self-cobra" && !admin ? [] : [option("delete", "Remove self-reference record")],
        };
        if (ask(t, d)) await drop(t, rec, d.title);
      }
    } else if (
      block.code === "blocked-reference" &&
      ["dispatch_job_employer_contacts", "grievances", "facilities"].includes(t)
    ) {
      const ref = inv.fks.find((f) => f.table === t && f.target === "contact" && f.rule.action === "block");
      if (!ref || b?.kind !== "read-only-records") continue;
      const d: Decision = {
        id: `role:${t}`,
        section: "contacts",
        title: ref.rule.label,
        keep: `${ref.keepCount} existing`,
        remove: b.records.map((r) => r.title).join(", "),
        options: admin ? [option("transfer", "Reassign these references to the kept contact")] : [],
      };
      if (t === "dispatch_job_employer_contacts") {
        const jobs =
          await rows(sql`SELECT j.id,j.employer_id, EXISTS(SELECT 1 FROM ${ident(t)} existing WHERE existing.job_id=j.id AND existing.contact_id=${keep.contact_id}) AS collision,
          EXISTS(SELECT 1 FROM employer_contacts ec WHERE ec.employer_id=j.employer_id AND ec.contact_id IN (${keep.contact_id},${remove.contact_id})) AS member
          FROM ${ident(t)} a JOIN ${ident("dispatch_jobs")} j ON j.id=a.job_id WHERE a.contact_id=${remove.contact_id} ORDER BY j.id`);
        evidence.push(jobs);
        if (jobs.length !== ref.removeCount || jobs.some((j) => j.collision || !j.member))
          d.refusal = "The job requires a unique contact linked to its employer.";
      }
      if (ask(t, d)) ref.rule = { ...ref.rule, action: "repoint" };
      handled.add(`${block.code}:${t}`);
    } else if (b?.kind === "employer-contact-role" || b?.kind === "provider-contact-role") {
      const ref = inv.fks.find((f) => f.table === t)!;
      if (ref.removeCount !== b.records.length) continue;
      const d: Decision = {
        id: t,
        section: "contacts",
        title: ref.rule.label,
        keep: `${ref.keepCount} existing`,
        remove: b.records
          .map((r) => `${r.organizationName}: ${r.contactTypeName ?? ""} ${r.position ?? ""}`)
          .join(", "),
        options:
          admin || b.kind === "employer-contact-role"
            ? [option("transfer", "Reassign these roles to the kept contact")]
            : [],
      };
      if (ask(t, d)) ref.rule = { ...ref.rule, action: "repoint" };
      handled.add(`${block.code}:${t}`);
    }
  }
  inv.blocks = inv.blocks.filter((b) => !handled.has(b.code) && !handled.has(`${b.code}:${b.table}`));
  if (inv.manual.some((m) => m.code === "duplicate-relations")) {
    const pairs =
      await rows(sql`SELECT to_jsonb(k) AS k,to_jsonb(r) AS r FROM ${ident("worker_relations")} r JOIN ${ident("worker_relations")} k ON k.relation_type=r.relation_type AND
      ((r.worker_1=${remove.id} AND k.worker_1=${keep.id} AND r.worker_2=k.worker_2) OR (r.worker_2=${remove.id} AND k.worker_2=${keep.id} AND r.worker_1=k.worker_1)) ORDER BY r.id,k.id`);
    for (const { k, r } of pairs) {
      const separate = !!(
        (k.end_ymd && r.start_ymd && k.end_ymd < r.start_ymd) ||
        (r.end_ymd && k.start_ymd && r.end_ymd < k.start_ymd)
      );
      const d: Decision = {
        id: `relation:${r.id}:${k.id}`,
        section: "contacts",
        title: "Matching relationship",
        keep: describe(k),
        remove: describe(r),
        options: separate ? [...chooseSide, option("both", "Retain distinct periods")] : chooseSide,
      };
      const op = ask("worker_relations", d);
      if (op && op !== "both") {
        const old = op === "keep" ? r : k,
          next = old === r ? k : r;
        relationReplacements.set(old.id, next.id);
        if (await schema.has("worker_trust_elections", "relationship_ids"))
          effects.push(
            sql`UPDATE ${ident("worker_trust_elections")} SET relationship_ids=array_replace(relationship_ids,${old.id},${next.id}) WHERE ${old.id}=ANY(relationship_ids)`,
          );
        if (await schema.has("trust_wmb", "source_relation_id"))
          effects.push(
            sql`UPDATE ${ident("trust_wmb")} SET source_relation_id=${next.id} WHERE source_relation_id=${old.id}`,
          );
        await drop("worker_relations", old, "Consolidate matching relationships");
      }
    }
  }
  for (const deleted of inv.drops.filter((d) => d.table === "worker_relations")) {
    const old = deleted.row.id,
      next = relationReplacements.get(old);
    if (next && inv.drops.some((d) => d.table === "worker_relations" && d.row.id === next))
      inv.blocks.push({ code: "relationship-cycle", message: "The replacement relationship must be retained." });
    const links = [];
    if (await schema.has("worker_trust_elections", "relationship_ids"))
      links.push(
        ...(await rows(
          sql`SELECT * FROM ${ident("worker_trust_elections")} WHERE ${old}=ANY(relationship_ids) ORDER BY id`,
        )),
      );
    if (await schema.has("trust_wmb", "source_relation_id"))
      links.push(
        ...(await rows(sql`SELECT * FROM ${ident("trust_wmb")} WHERE source_relation_id=${old} ORDER BY id`)),
      );
    if (links.length) {
      inv.digests[`links:${old}`] = digest(links);
      if (!next)
        inv.blocks.push({
          code: "relationship-required",
          message: "This relationship is referenced by coverage records and cannot be deleted.",
        });
      else
        inv.notices.push({
          code: "relationship-reassigned",
          message: `Repoint ${links.length} coverage reference(s) from relationship ${old} to ${next}.`,
        });
    }
  }
  if (!inv.sharedContact)
    for (const t of ["contact_phone", "contact_postal"]) {
      if (!inv.fks.find((f) => f.table === t)?.removeCount) continue;
      const records = await rows(
        sql`SELECT * FROM ${ident(t)} WHERE contact_id IN (${keep.contact_id},${remove.contact_id}) ORDER BY id`,
      );
      const label = (r: any) =>
        r.phone_number ??
        [r.street, r.street2, r.city, r.state, r.postal_code, r.country].filter(Boolean).join(" ");
      const show = (contact: string) =>
        records
          .filter((r) => r.contact_id === contact)
          .map((r) => `${label(r)}${r.is_primary ? " (primary)" : ""}${!r.is_active ? " (inactive)" : ""}`)
          .join("\n") || "None";
      const active = records.filter((r) => r.is_active);
      const d: Decision = {
        id: t,
        section: "contacts",
        title: t === "contact_phone" ? "Phone numbers" : "Postal addresses",
        keep: show(keep.contact_id),
        remove: show(remove.contact_id),
        options: active.length
          ? active.map((r) =>
              option(r.id, `Make ${r.contact_id === keep.contact_id ? "kept" : "duplicate"} ${label(r)} primary`),
            )
          : [option("inactive", "Keep inactive history")],
      };
      const primary = ask(t, d);
      if (primary && active.length) {
        effects.push(
          sql`UPDATE ${ident(t)} SET is_primary=false WHERE contact_id IN (${keep.contact_id},${remove.contact_id})`,
          sql`UPDATE ${ident(t)} SET is_primary=true WHERE id=${primary}`,
        );
        for (const r of active.filter((r) => r.id !== primary)) {
          const side = r.contact_id === keep.contact_id ? "keep" : "remove";
          const choice = ask(t, {
            id: `${t}:${r.id}`,
            section: "contacts",
            title: `Secondary ${d.title.toLowerCase()}`,
            keep: side === "keep" ? label(r) : "—",
            remove: side === "remove" ? label(r) : "—",
            options: [
              option("retain", "Retain as secondary"),
              option("deactivate", "Deactivate and retain history"),
            ],
          });
          if (choice === "deactivate") effects.push(sql`UPDATE ${ident(t)} SET is_active=false WHERE id=${r.id}`);
        }
      }
    }
  for (const ref of inv.polys) {
    if (!ref.ref.dedupeOn?.length || !ref.removeCount || !ref.keepCount) continue;
    const { table, column, dedupeOn } = ref.ref;
    const same = sql.join(
      dedupeOn.map((col) => sql`k.${ident(col)} IS NOT DISTINCT FROM r.${ident(col)}`),
      sql` AND `,
    );
    const matches = await rows(
      sql`SELECT r.* FROM ${ident(table)} r JOIN ${ident(table)} k ON ${same} WHERE r.${ident(column)}=${remove.id} AND k.${ident(column)}=${keep.id} ORDER BY r.id`,
    );
    for (const m of matches) await drop(table, m, `${ref.ref.label}: consolidate matching copies.`);
    ref.removeCount -= matches.length;
  }
  inv.manual = inv.manual.filter(
    (m) => !["duplicate-relations", "contact-review", "ssn-missing"].includes(m.code),
  );
  inv.blocks.push(...inv.manual);
  if ((await schema.has("worker_dispatch_status")) && (await schema.has("dispatches"))) {
    const status = await rows(
      sql`SELECT id FROM ${ident("worker_dispatch_status")} WHERE worker_id IN (${keep.id},${remove.id}) AND status='available'`,
    );
    const primary = await rows(
      sql`SELECT id FROM ${ident("dispatches")} WHERE worker_id IN (${keep.id},${remove.id}) AND status='accepted' AND is_primary`,
    );
    if (
      status.some((s) => !inv.drops.some((d) => d.table === "worker_dispatch_status" && d.row.id === s.id)) &&
      primary.some(
        (p) =>
          !dispatches.some((d) => d.dispatchId === p.id) &&
          !inv.drops.some((d) => d.table === "dispatches" && d.row.id === p.id),
      )
    ) {
      const d: Decision = {
        section: "employment",
        id: "availability",
        title: "Accepted primary dispatch requires unavailable status",
        keep: "An accepted dispatch remains",
        remove: "Available status would remain",
        options: admin ? [option("unavailable", "Set merged worker to not available")] : [],
      };
      if (ask("worker_dispatch_status", d))
        effects.push(
          sql`UPDATE ${ident("worker_dispatch_status")} SET status='not_available' WHERE worker_id IN (${keep.id},${remove.id})`,
        );
    }
  }
  inv.notices.push({
    code: "contact-outcome",
    message: inv.sharedContact
      ? "Retain shared contact and its references."
      : "Remove the duplicate contact after moving its references.",
  });
  for (const d of inv.drops) {
    if (d.row.id) {
      // Dropping a row must not silently cascade into an unreviewed child.
      const children = await rows(
        sql`SELECT c.conrelid::regclass::text AS child,a.attname AS col FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1] WHERE c.contype='f' AND c.confrelid=to_regclass(${`public.${d.table}`})`,
      );
      for (const child of children) {
        if (
          d.table === "worker_relations" &&
          child.child === "trust_wmb" &&
          child.col === "source_relation_id" &&
          relationReplacements.has(d.row.id)
        )
          continue;
        const linked = await rows(
          sql`SELECT 1 FROM ${ident(child.child)} WHERE ${ident(child.col)}::text=${d.row.id} LIMIT 1`,
        );
        if (linked.length)
          inv.blocks.push({
            code: "dependent-record",
            message: `${d.table} ${d.row.id} is still used by ${child.child}. It cannot be removed.`,
          });
      }
    }
    if (!d.row.id || archives.some((x: any) => x.duplicate.id === d.row.id || x.kept.id === d.row.id)) continue;
    if (
      (await schema.has("ledger")) &&
      (await rows(sql`SELECT id FROM ledger WHERE reference_id=${d.row.id} LIMIT 1`)).length
    )
      inv.blocks.push({ code: "linked", message: `${d.table} ${d.row.id} still has ledger history.` });
  }
  return {
    dispatches,
    decisions,
    corrections,
    chosen,
    effects,
    archives,
    copySsn,
    copySirius,
    login: selectedLogin.id,
    evidence,
  };
}
