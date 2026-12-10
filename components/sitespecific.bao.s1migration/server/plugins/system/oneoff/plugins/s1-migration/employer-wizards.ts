import { sql, type SQL } from "drizzle-orm";
import { getClient, runInTransaction } from "../../../../../../../../server/storage/transaction-context";
import { createHash } from "node:crypto";
import {
  CORRECTION_UPLOAD_TYPE, S1_IMPORT_KIND, s1ImportedUpload, uploadLaunchArguments, type S1ImportedUpload,
} from "../../../../../../../sitespecific.bao/shared/s1-imported-upload";

// Migration-only SQL belongs to the S1 Oneoff. No HTTP execution route.
const ENTITY = "s1_employer_wizard";
const LOADER = "s1-employer-wizards";
async function rows<T>(query: SQL): Promise<T[]> {
  return (await getClient().execute(query) as unknown as { rows: T[] }).rows;
}
export interface StagedUploadNode {
  nid: number;
  created: number | null;
  changed: number | null;
  fields: Record<string, unknown>;
}
function sourceRow(row: StagedUploadNode): StagedUploadNode {
  return { ...row, nid: Number(row.nid),
    created: row.created == null ? null : Number(row.created),
    changed: row.changed == null ? null : Number(row.changed) };
}

/** What the CLI resolved from staging for one S1 employer upload feed. */
export interface MigratedUploadSource {
  s1Import: S1ImportedUpload;
  year: number;
  month: number;
  wizardType: "bao_monthly_hours" | typeof CORRECTION_UPLOAD_TYPE;
  /** Corrections: the other feeds listed by the same smf:ehrs parent. */
  siblingFeedNids: number[];
}
export type CorrectionLink = "linked" | "no_original" | "several_originals";
export interface ReconcileResult {
  outcome: "created" | "updated" | "unchanged";
  /** `s2` once S2 work has started on the record (handoff). */
  ownership: "loader" | "s2";
  /** After handoff: which S1 facts no longer match the S2-owned record. */
  sourceChanged: string[];
  correctionLink?: CorrectionLink;
}

const ORIGINAL_SOURCE_TYPE = "sirius_smf_feed_ehrs";
const MIGRATED_TYPES = ["bao_monthly_hours", CORRECTION_UPLOAD_TYPE];
export const migratedUploadWizardId = (feedNid: number) => `s1-employer-upload-${feedNid}`;

interface WizardRow {
  id: string; type: string; status: string; current_step: string | null; entity_id: string | null;
  data: Record<string, any> | null; date_matches: boolean;
  wm_employer_id: string | null; wm_year: number | null; wm_month: number | null;
}
const WIZARD_COLUMNS = (createdEpoch: number) => sql`w.id, w.type, w.status, w.current_step, w.entity_id, w.data,
  w.date = to_timestamp(${createdEpoch}) AT TIME ZONE current_setting('TimeZone') AS date_matches,
  wm.employer_id AS wm_employer_id, wm.year AS wm_year, wm.month AS wm_month`;
type OwnedState = Record<string, unknown>;

function canonical(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().filter(k => record[k] !== undefined)
    .map(k => `${JSON.stringify(k)}:${canonical(record[k])}`).join(",")}}`;
}
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const has = (data: Record<string, any> | null | undefined, key: string) =>
  !!data && Object.prototype.hasOwnProperty.call(data, key);

/**
 * "S2 has started" on a migrated upload: any step progress, a status other
 * than the two the loader writes, or an upload pointer at a file that is not
 * one the S1 file loader attached to this record for this feed (staff
 * uploaded their own). A pointer at an S1 file of the feed — current, or
 * prior after S1 replaced it — is still loader-owned. Shared by both loaders.
 */
export async function migratedUploadHandedOff(
  wizard: { id: string; status: string; data: unknown }, feedNid: number,
): Promise<boolean> {
  const data = (wizard.data ?? {}) as Record<string, any>;
  if (has(data, "progress")) return true;
  if (wizard.status !== "draft" && wizard.status !== "completed") return true;
  if (data.uploadedFileId == null) return false;
  const [s1File] = await rows<{ ok: boolean }>(sql`
    SELECT EXISTS (SELECT 1 FROM entity_files e JOIN files f ON f.id = e.file_id
      WHERE e.context_id = 'wizard' AND e.entity_id = ${wizard.id} AND f.id::text = ${String(data.uploadedFileId)}
        AND f.metadata->'s1'->>'fid' IS NOT NULL AND e.data->>'s1FeedNid' = ${String(feedNid)}) AS ok`);
  return !s1File?.ok;
}

/** Wizards of original (non-correction) S1 uploads among the given feeds. */
async function originalUploadWizards(feedNids: number[]): Promise<string[]> {
  if (!feedNids.length) return [];
  const ids = feedNids.map(migratedUploadWizardId);
  const found = await rows<{ id: string; data: unknown }>(sql`
    SELECT id, data FROM wizards WHERE id IN (${sql.join(ids.map(i => sql`${i}`), sql`, `)}) ORDER BY id`);
  return found.filter(w => {
    const p = s1ImportedUpload(w.data);
    return p && w.id === migratedUploadWizardId(p.feedNid) && p.sourceType === ORIGINAL_SOURCE_TYPE;
  }).map(w => w.id);
}

/** Before handoff: loader fields replaced, everything else carried through. */
function beforeHandoffData(existing: Record<string, any> | null | undefined, src: MigratedUploadSource,
  correctsWizardId: string | null): Record<string, any> {
  const { historicalEmployerUpload: _legacy, correctsWizardId: _link, withholdingEnabled: _w, ...rest } = existing ?? {};
  return {
    ...rest,
    launchArguments: { year: src.year, month: src.month },
    s1Import: src.s1Import,
    ...(src.wizardType === CORRECTION_UPLOAD_TYPE ? { correctsWizardId } : { withholdingEnabled: true }),
  };
}
function ownedBeforeHandoffData(data: Record<string, any> | null): OwnedState {
  const d = data ?? {};
  return {
    launchArguments: d.launchArguments ?? null, s1Import: d.s1Import ?? null,
    correctsWizardId: has(d, "correctsWizardId") ? { value: d.correctsWizardId } : "absent",
    withholdingEnabled: has(d, "withholdingEnabled") ? { value: d.withholdingEnabled } : "absent",
    legacyMarker: has(d, "historicalEmployerUpload"),
  };
}
/**
 * After handoff: only `s1Import` is refreshed. A first-shape record whose
 * period lived only on the old marker keeps that same period, now in
 * `launchArguments`, so dropping the marker never changes what S2 reads.
 */
function afterHandoffData(existing: Record<string, any> | null, s1Import: S1ImportedUpload): Record<string, any> {
  const { historicalEmployerUpload: _legacy, ...rest } = existing ?? {};
  const period = uploadLaunchArguments(existing);
  const launch = rest.launchArguments && typeof rest.launchArguments === "object" ? rest.launchArguments : {};
  if ((launch.year == null || launch.month == null) && period.year != null && period.month != null) {
    rest.launchArguments = { ...launch, year: period.year, month: period.month };
  }
  // The accepted baseline survives every refresh: set once at handoff from
  // the status S1 had then, changed only by an operator accepting a new one.
  const prior = s1ImportedUpload(existing);
  const handoffSourceStatus = prior?.handoffSourceStatus ?? prior?.sourceStatus ?? s1Import.sourceStatus;
  return { ...rest, s1Import: { ...s1Import, handoffSourceStatus } };
}
function ownedAfterHandoff(data: Record<string, any> | null): OwnedState {
  const d = data ?? {};
  const launch = d.launchArguments ?? {};
  return { s1Import: d.s1Import ?? null, legacyMarker: has(d, "historicalEmployerUpload"),
    period: launch.year != null && launch.month != null };
}

export const s1EmployerWizards = {
  async prerequisites() {
    const [state] = await rows<{ ready: boolean }>(sql`
      SELECT to_regclass('s1_staging.records') IS NOT NULL
         AND to_regclass('s1_staging.id_map') IS NOT NULL
         AND to_regclass('public.wizards') IS NOT NULL
         AND to_regclass('public.wizard_employer_monthly') IS NOT NULL AS ready`);
    if (!state?.ready) throw new Error("Employer upload history requires staging, employer mappings, and monthly wizard tables.");
    const counts = await rows<{ bundle: string; n: number }>(sql`
      SELECT bundle, count(*)::int AS n FROM s1_staging.records
      WHERE bundle IN ('sirius_feed', 'sirius_log', 'grievance_shop') GROUP BY bundle`);
    for (const bundle of ["sirius_feed", "sirius_log", "grievance_shop"]) {
      if (!counts.some(r => r.bundle === bundle && r.n > 0)) throw new Error(`Required staged bundle missing or empty: ${bundle}`);
    }
  },
  async context() {
    const parents = await rows<StagedUploadNode>(sql`
      SELECT nid, created, changed, jsonb_build_object(
        'field_sirius_category', fields->'field_sirius_category',
        'field_sirius_notes', fields->'field_sirius_notes',
        'field_sirius_log_handler', fields->'field_sirius_log_handler') AS fields
      FROM s1_staging.records WHERE bundle = 'sirius_log'
        AND jsonb_path_exists(fields, '$.field_sirius_category.** ? (@ == "smf:ehrs")')
      ORDER BY nid`);
    const employers = await rows<{ nid: number }>(sql`
      SELECT nid FROM s1_staging.records WHERE bundle = 'grievance_shop'`);
    const mappings = await rows<{ s1_id: number }>(sql`
      SELECT s1_id FROM s1_staging.id_map WHERE entity = ${ENTITY}`);
    return { parents: parents.map(sourceRow), employers: new Set(employers.map(r => Number(r.nid))),
      mappedFeeds: new Set(mappings.map(r => Number(r.s1_id))) };
  },
  async page(after: number) {
    const page = await rows<StagedUploadNode>(sql`
      SELECT nid, created, changed, jsonb_build_object(
        'field_sirius_type', fields->'field_sirius_type',
        'field_sirius_feed_status', fields->'field_sirius_feed_status',
        'field_grievance_shop', fields->'field_grievance_shop',
        'field_sirius_json', fields->'field_sirius_json') AS fields
      FROM s1_staging.records WHERE bundle = 'sirius_feed' AND nid > ${after}
      ORDER BY nid LIMIT 100`);
    return page.map(sourceRow);
  },
  /**
   * Converge one migrated upload (logic version 2). Before S2 work starts the
   * loader owns the record's identity fields; after handoff it refreshes only
   * `data.s1Import` and reports what S1 changed. Verification and the
   * fingerprint cover exactly the fields owned in the record's current state.
   */
  async reconcile(src: MigratedUploadSource, logicVersion: number, dryRun: boolean): Promise<ReconcileResult> {
    return runInTransaction(async () => {
      const client = getClient();
      const feedNid = src.s1Import.feedNid;
      await client.execute(sql`SET LOCAL lock_timeout = '10s'`);
      await client.execute(sql`SET LOCAL statement_timeout = '60s'`);
      await client.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${"s1-employer-wizard:" + feedNid}, 0))`);
      const employers = await rows<{ id: string }>(sql`
        SELECT e.id FROM s1_staging.id_map m JOIN employers e ON e.id = m.s2_id
        WHERE m.entity = 'employer' AND m.s1_id = ${src.s1Import.employerNid} AND NOT m.stub
          AND m.s1_deleted_at IS NULL FOR KEY SHARE OF e`);
      if (employers.length !== 1) throw new Error("destination_employer_missing");
      const employerId = employers[0].id;
      const id = migratedUploadWizardId(feedNid);
      const mappings = await rows<{ s2_id: string; loader: string; stub: boolean }>(sql`
        SELECT s2_id, loader, stub FROM s1_staging.id_map
        WHERE entity = ${ENTITY} AND s1_id = ${feedNid} FOR UPDATE`);
      if (mappings.some(m => m.s2_id !== id || m.loader !== LOADER || m.stub)) throw new Error("source_identity_conflict");
      // Either provenance shape identifies the record during conversion.
      const targets = await rows<WizardRow>(sql`
        SELECT ${WIZARD_COLUMNS(src.s1Import.createdEpoch)}
        FROM wizards w LEFT JOIN wizard_employer_monthly wm ON wm.wizard_id = w.id
        WHERE w.id = ${id}
           OR (w.data->'s1Import'->>'kind' = ${S1_IMPORT_KIND} AND w.data->'s1Import'->>'feedNid' = ${String(feedNid)})
           OR (w.data->'historicalEmployerUpload'->>'kind' = ${S1_IMPORT_KIND}
               AND w.data->'historicalEmployerUpload'->>'feedNid' = ${String(feedNid)})
        FOR UPDATE OF w`);
      // A native wizard (no provenance) is never adopted, even at our id.
      if (targets.length > 1 || targets.some(t => t.id !== id || !MIGRATED_TYPES.includes(t.type) ||
          s1ImportedUpload(t.data)?.feedNid !== feedNid)) throw new Error("destination_identity_conflict");
      const existing = targets[0];
      const correction = src.wizardType === CORRECTION_UPLOAD_TYPE;
      let link: CorrectionLink | undefined;
      let correctsWizardId: string | null = null;
      if (correction) {
        const originals = await originalUploadWizards(src.siblingFeedNids);
        link = originals.length === 1 ? "linked" : originals.length === 0 ? "no_original" : "several_originals";
        correctsWizardId = originals.length === 1 ? originals[0] : null;
      }
      const handedOff = existing ? await migratedUploadHandedOff(existing, feedNid) : false;
      const desired = handedOff
        ? afterHandoffData(existing!.data, src.s1Import)
        : beforeHandoffData(existing?.data, src, correctsWizardId);
      const want: OwnedState = handedOff ? ownedAfterHandoff(desired) : {
        ...ownedBeforeHandoffData(desired), type: src.wizardType,
        status: src.s1Import.sourceStatus === "complete" ? "completed" : "draft",
        currentStep: desired.uploadedFileId != null ? "map" : "upload",
        entityId: employerId, dateMatches: true,
        monthly: { employerId, year: src.year, month: src.month },
      };
      const owned = (row: WizardRow): OwnedState => handedOff ? ownedAfterHandoff(row.data) : {
        ...ownedBeforeHandoffData(row.data), type: row.type, status: row.status, currentStep: row.current_step,
        entityId: row.entity_id, dateMatches: row.date_matches,
        monthly: { employerId: row.wm_employer_id, year: row.wm_year, month: row.wm_month },
      };
      const fingerprint = sha256(canonical({ ownership: handedOff ? "s2" : "loader", owned: want }));
      // After handoff S2 owns identity; report what S1 changed beneath it.
      const sourceChanged: string[] = [];
      if (handedOff && existing) {
        const baseline = (desired.s1Import as S1ImportedUpload).handoffSourceStatus;
        if (existing.entity_id !== employerId) sourceChanged.push("employer");
        if (existing.wm_year !== src.year || existing.wm_month !== src.month) sourceChanged.push("period");
        if (existing.type !== src.wizardType) sourceChanged.push("type");
        // Against the accepted baseline, not the previous refresh, so the
        // finding repeats on every run until it is reconciled.
        if (baseline !== src.s1Import.sourceStatus) sourceChanged.push("status");
      }
      const unchanged = !!existing && canonical(owned(existing)) === canonical(want) && mappings.length === 1;
      const outcome = !existing ? "created" : unchanged ? "unchanged" : "updated";
      if (!dryRun) {
        const data = JSON.stringify(desired);
        if (!existing) {
          await client.execute(sql`
            INSERT INTO wizards (id, date, type, status, current_step, entity_id, data)
            VALUES (${id}, to_timestamp(${src.s1Import.createdEpoch}) AT TIME ZONE current_setting('TimeZone'),
              ${want.type}, ${want.status}, ${want.currentStep}, ${employerId}, ${data}::jsonb)`);
        } else if (!unchanged && !handedOff) {
          await client.execute(sql`
            UPDATE wizards SET date = to_timestamp(${src.s1Import.createdEpoch}) AT TIME ZONE current_setting('TimeZone'),
              type = ${want.type}, status = ${want.status}, current_step = ${want.currentStep},
              entity_id = ${employerId}, data = ${data}::jsonb
            WHERE id = ${id}`);
        } else if (!unchanged) {
          await client.execute(sql`UPDATE wizards SET data = ${data}::jsonb WHERE id = ${id}`);
        }
        if (!handedOff) {
          await client.execute(sql`
            INSERT INTO wizard_employer_monthly (wizard_id, employer_id, year, month)
            VALUES (${id}, ${employerId}, ${src.year}, ${src.month})
            ON CONFLICT (wizard_id) DO UPDATE SET employer_id = EXCLUDED.employer_id,
              year = EXCLUDED.year, month = EXCLUDED.month`);
        }
        await client.execute(sql`
          INSERT INTO s1_staging.id_map
            (entity, s1_id, s2_id, stub, loader, consumed_fingerprint, logic_version, last_synced_at)
          VALUES (${ENTITY}, ${feedNid}, ${id}, false, ${LOADER}, ${fingerprint}, ${logicVersion}, now())
          ON CONFLICT (entity, s1_id) DO UPDATE SET consumed_fingerprint = EXCLUDED.consumed_fingerprint,
            logic_version = EXCLUDED.logic_version, last_synced_at = now(), s1_deleted_at = NULL`);
        const [after] = await rows<WizardRow>(sql`
          SELECT ${WIZARD_COLUMNS(src.s1Import.createdEpoch)}
          FROM wizards w LEFT JOIN wizard_employer_monthly wm ON wm.wizard_id = w.id WHERE w.id = ${id}`);
        const [map] = await rows<{ ok: boolean }>(sql`
          SELECT s2_id = ${id} AND loader = ${LOADER} AND NOT stub AND consumed_fingerprint = ${fingerprint}
            AND logic_version = ${logicVersion} AS ok
          FROM s1_staging.id_map WHERE entity = ${ENTITY} AND s1_id = ${feedNid}`);
        if (!after || !map?.ok || canonical(owned(after)) !== canonical(want) ||
            s1ImportedUpload(after.data)?.feedNid !== feedNid) throw new Error("destination_verification_failed");
      }
      return { outcome, ownership: handedOff ? "s2" : "loader", sourceChanged, correctionLink: link };
    });
  },
  async missingSourceCount() {
    const [r] = await rows<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM s1_staging.id_map m
      WHERE m.entity = ${ENTITY} AND m.loader = ${LOADER} AND NOT EXISTS (
        SELECT 1 FROM s1_staging.records r WHERE r.bundle = 'sirius_feed' AND r.nid = m.s1_id)`);
    return r.n;
  },
};
