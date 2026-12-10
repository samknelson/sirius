/**
 * Reproducible local-only rehearsal. Requires initdb/pg_ctl and installed npm
 * dependencies. Starts its OWN PostgreSQL cluster; never inherits DB/AWS env.
 * Run after: npx tsc -p tsconfig.scripts.json --noEmit
 */
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import pg from "pg";

const migrationScriptPath = relative => fileURLToPath(new URL("../" + relative, import.meta.url));
const root = await mkdtemp(join(tmpdir(), "sirius-s1-files-"));
console.log(`Private file rehearsal output: ${root}`);
await mkdir(`${root}/archive/private`, { recursive: true });
await mkdir(`${root}/destination`, { recursive: true });
const env = { PATH: process.env.PATH, HOME: root, TZ: "America/Los_Angeles",
  NODE_ENV: "test", CRON_EXECUTION: "disabled", AWS_EC2_METADATA_DISABLED: "true",
  FILESYSTEMS: JSON.stringify({ private: { name: "Synthetic", provider: "local", access: "private",
    provider_settings: { base_path: `${root}/destination` } } }) };
const port = 55449;
const url = `postgresql://fixture@127.0.0.1:${port}/s1_file_target?sslmode=disable`;
env.EXTERNAL_DATABASE_URL = url;
env.DATABASE_URL = url;
function command(program, args, extra = {}) {
  const r = spawnSync(program, args, { env: { ...env, ...extra }, encoding: "utf8", timeout: 180000, maxBuffer: 20 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`synthetic command failed: ${program}\n${r.stdout ?? ""}\n${r.stderr ?? ""}`);
  return r;
}
command("initdb", ["-D", `${root}/pg`, "-U", "fixture", "-A", "trust", "--no-locale"]);
command("pg_ctl", ["-D", `${root}/pg`, "-l", `${root}/postgres.log`, "-o", `-h 127.0.0.1 -p ${port} -k ${root}`, "start"]);
let client;
let checks = 0;
try {
  const admin = new pg.Client({ connectionString: url.replace("/s1_file_target?", "/postgres?") });
  await admin.connect();
  await admin.query("CREATE DATABASE s1_file_source");
  await admin.query("CREATE DATABASE s1_file_target");
  await admin.end();
  command("node", ["--import", "tsx", migrationScriptPath("dev/file-fixture.ts"), "schema"]);
  client = new pg.Client({ connectionString: url }); await client.connect();
  assert.equal((await client.query("SELECT current_database() AS name")).rows[0].name, "s1_file_target");
  const q = (sql, values) => client.query(sql, values);
  await q("INSERT INTO variables(name,value) VALUES ('system_mode','\"maintenance\"'),('components','{\"ledger\":true}')");
  await q("INSERT INTO variables(name,value) VALUES ('entity_files_config',$1::jsonb)", [JSON.stringify(
    Object.fromEntries(["worker", "employer", "ledger_payment", "wizard"].map(c => [c, { file_system: "private", directory: `${c}/:entity-id` }]))
  )]);
  await q("INSERT INTO contacts(id,display_name) VALUES ('contact-a','Synthetic A'),('contact-b','Synthetic B')");
  await q("INSERT INTO workers(id,contact_id,sirius_id) VALUES ('worker-a','contact-a','1'),('worker-b','contact-b','4')");
  await q("INSERT INTO employers(id,name) VALUES ('employer-a','Synthetic Employer')");
  await q("INSERT INTO options_ledger_payment_type(id,name) VALUES ('payment-type','Synthetic')");
  await q("INSERT INTO ledger_accounts(id,name) VALUES ('account-a','Synthetic')");
  await q("INSERT INTO ledger_ea(id,account_id,entity_type,entity_id) VALUES ('ea-a','account-a','employer','employer-a')");
  await q("INSERT INTO ledger_payments(id,amount,status,payment_type,ledger_ea_id) VALUES ('payment-a','1','cleared','payment-type','ea-a')");
  const source = new pg.Client({ connectionString: url.replace("/s1_file_target?", "/s1_file_source?") });
  await source.connect();
  assert.equal((await source.query("SELECT current_database() AS name")).rows[0].name, "s1_file_source");
  await source.query("CREATE TABLE file_managed(fid bigint PRIMARY KEY,uid bigint,filename text,uri text,filemime text,filesize bigint,status integer,timestamp bigint)");
  for (let fid = 1; fid <= 7; fid++) {
    await source.query("INSERT INTO file_managed VALUES($1,8,$2,$3,'APPLICATION/PDF',9,1,1600000000)",
      [fid, `CANARY_FILENAME_${fid}.pdf`, `private://CANARY_URI_${fid}`]);
    await writeFile(`${root}/archive/private/CANARY_URI_${fid}`, "synthetic");
  }
  await source.end();
  command("node", ["--import", "tsx", migrationScriptPath("dev/file-fixture.ts"), "stage"]);
  await q(`INSERT INTO s1_staging.id_map(entity,s1_id,s2_id,loader) VALUES
    ('worker',1,'worker-a','fixture'),('worker',4,'worker-b','fixture'),
    ('employer',2,'employer-a','fixture'),('payment',3,'payment-a','fixture')`);
  await q("INSERT INTO users(id,email) VALUES ('uploader-a','synthetic-uploader@example.test')");
  await q(`INSERT INTO s1_staging.id_map(entity,s1_id,s2_id,stub,loader) VALUES
    ('user',8,'uploader-a',true,'fixture'),('user',9,'uploader-a',false,'fixture'),
    ('user',10,'missing-user',false,'fixture')`);
  await q("UPDATE s1_staging.raw_file_managed SET uid=9 WHERE fid=2");
  await q("UPDATE s1_staging.raw_file_managed SET uid=10 WHERE fid=3");
  const allowed = "mapping_repaired,mapping_dangling,size_differs";
  const refuse = async (args, reason) => {
    const r = spawnSync("node", ["--import", "tsx", migrationScriptPath("load-files.ts"),
      "--archive-directory", `${root}/archive`, ...args], { env, encoding: "utf8", timeout: 180000 });
    assert.equal(r.status, 1);
    assert.ok(!/CANARY_/.test(`${r.stdout}${r.stderr}`));
    if (reason) assert.ok(`${r.stdout}${r.stderr}`.includes(reason));
  };
  // First-ever dry run must work without types and leave every tracked table intact.
  const snapshot = async () => {
    const values = [];
    for (const table of ["files", "entity_files", "options_file_type", "s1_staging.id_map",
      "s1_staging.runs", "variables", "entity_metadata", "winston_logs",
      "s1_staging.raw_file_managed", "s1_staging.file_inventory_evidence", "s1_staging.file_inventory_attempt"]) {
      values.push((await q(`SELECT to_jsonb(t)::text AS row FROM ${table} t ORDER BY to_jsonb(t)::text`)).rows);
    }
    return JSON.stringify(values);
  };
  const emptySnapshot = await snapshot();
  let r = await run(["--dry-run"]);
  assert.equal(r.detail.fileTypesToCreate, 8);
  assert.equal(r.detail.archiveHeads, 6);
  assert.equal(r.detail.archiveGets, 0);
  assert.equal(await snapshot(), emptySnapshot);
  assert.equal((await readdir(`${root}/destination`, { recursive: true })).length, 0);
  // Name collisions and incompatible existing definitions remain fatal in both modes.
  await q("INSERT INTO options_file_type(id,name) VALUES ('collision','Payment Document')");
  await refuse([]);
  await refuse(["--dry-run"]);
  assert.equal((await q("SELECT count(*)::int n FROM options_file_type")).rows[0].n, 1);
  await q("DELETE FROM options_file_type WHERE id='collision'");
  await q(`INSERT INTO options_file_type(id,name,sirius_id,data) VALUES
    ('wrong','Member Document','s1-file-member-document','{"contextIds":["employer"]}')`);
  await refuse([]); await refuse(["--dry-run"]);
  await q("DELETE FROM options_file_type WHERE id='wrong'");
  async function run(args = [], exit = 0, fixtureMode) {
    const resultPath = `${root}/result.json`;
    await rm(resultPath, { force: true });
    const r = spawnSync("node", ["--import", "tsx", ...(fixtureMode
      ? [migrationScriptPath("dev/file-fixture.ts"), fixtureMode] : [migrationScriptPath("load-files.ts")]),
      "--archive-directory", `${root}/archive`, "--migration-mode", "--allow-findings", allowed, ...args],
      { env: { ...env, S1_RESULT_JSON_PATH: resultPath }, encoding: "utf8",
        timeout: fixtureMode === "loader-lock-longevity" ? 960000 : 180000, maxBuffer: 10 * 1024 * 1024 });
    const output = `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
    assert.ok(!/CANARY_(?:FILENAME|URI|MATERIAL|NODE)/.test(output), "console canary");
    if (r.status !== exit) throw new Error(`loader expected ${exit}, got ${r.status}\n${output}`);
    const result = JSON.parse(await readFile(resultPath, "utf8"));
    assert.ok(!/CANARY_/.test(JSON.stringify(result)), "report canary");
    checks++;
    return result;
  }
  // An exhausted extraction blocks writes despite the prior count proof.
  command("node", ["--import", "tsx", migrationScriptPath("dev/file-stage-fixture.ts")]);
  const blockedSnapshot = await snapshot();
  await refuse([], "file_inventory_unverified");
  assert.equal(await snapshot(), blockedSnapshot);
  await q("UPDATE s1_staging.file_inventory_attempt SET status='verified'");
  // Wrong S1 filesize is a one-time archive observation, not a daily finding.
  await q("UPDATE s1_staging.raw_file_managed SET filesize=999 WHERE fid=1");
  r = await run();
  assert.equal(r.findings.filter(f => f.kind === "size_differs").length, 1);
  assert.equal(r.summary.created, 6); assert.equal(r.verify.failures, 0);
  assert.equal(r.detail.archive_only, 1);
  assert.equal((await q("SELECT uploaded_by FROM files WHERE metadata->'s1'->>'fid'='2'")).rows[0].uploaded_by, "uploader-a");
  for (const fid of [1, 3]) assert.equal((await q("SELECT uploaded_by FROM files WHERE metadata->'s1'->>'fid'=$1", [String(fid)])).rows[0].uploaded_by, "system:s1-migration");
  command("node", ["--import", "tsx", migrationScriptPath("dev/file-fixture.ts"), "access"]);
  r = await run(); assert.equal(r.summary.unchanged, 6); assert.equal(r.detail.archiveGets, 0);
  assert.equal(r.findings.length, 0);
  assert.equal(r.summary.updated + r.summary.created + r.summary.deleted, 0);
  // Provider-stat verification failure remains retryable on an ordinary run.
  const existingPath = (await q("SELECT storage_path FROM files WHERE metadata->'s1'->>'fid'='1'")).rows[0].storage_path;
  await writeFile(`${root}/destination/${existingPath}`, "short");
  r = await run(["--force-reconcile"], 1); assert.equal(r.verify.failures, 1);
  await writeFile(`${root}/destination/${existingPath}`, "synthetic");
  r = await run(); assert.equal(r.verify.failures, 0); assert.equal(r.detail.archiveGets, 0);
  await q(`UPDATE s1_staging.records SET fields=jsonb_set(fields,'{field_sirius_json}',
    to_jsonb('{"material":{"title":"CANARY_MATERIAL_CHANGED"}}'::text)) WHERE nid=10`);
  r = await run(); assert.equal(r.detail.metadataUpdates, 1); assert.equal(r.detail.archiveGets, 0);
  await q("DELETE FROM s1_staging.id_map WHERE entity='file' AND s1_id=1");
  r = await run(); assert.equal(r.detail.archiveGets, 0); assert.ok(r.findings.some(f => f.kind === "mapping_repaired"));
  await q("DELETE FROM files WHERE id=(SELECT s2_id FROM s1_staging.id_map WHERE entity='file' AND s1_id=2)");
  r = await run(); assert.equal(r.summary.created, 1); assert.ok(r.findings.some(f => f.kind === "mapping_dangling"));
  // The attachment-bearing logs are deliberately not restaged or edited.
  await q(`INSERT INTO s1_staging.records(bundle,nid,fields) VALUES('sirius_log',900,
    '{"field_sirius_category":"sirius_worker","field_sirius_type":"merge","field_sirius_log_handler":[4],"field_sirius_json":"{\\"nid\\":1}"}')`);
  r = await run(); assert.equal(r.summary.updated, 3);
  assert.equal((await q("SELECT entity_id FROM entity_files WHERE data->>'s1Fid'='1'")).rows[0].entity_id, "worker-b");
  const before = await snapshot();
  r = await run(["--dry-run"]);
  assert.equal(await snapshot(), before);
  await q("DELETE FROM s1_staging.records WHERE nid=12");
  r = await run(); assert.equal(r.summary.deleted, 1);
  assert.equal((await readFile(`${root}/archive/private/CANARY_URI_3`, "utf8")), "synthetic");
  assert.equal((await q("SELECT count(*)::int AS n FROM files")).rows[0].n, 5);
  async function add(fid, { uri = `private://CANARY_URI_${fid}`, timestamp = 1600000000, bytes = "synthetic", category = "comment" } = {}) {
    await q(`INSERT INTO s1_staging.raw_file_managed(fid,uid,filename,uri,filemime,filesize,status,timestamp,content_hash)
      VALUES($1,8,'CANARY_FILENAME.pdf',$2,'application/pdf',9,1,$3,$4)`, [fid, uri, timestamp, `hash-${fid}`]);
    await q(`INSERT INTO s1_staging.records(bundle,nid,title,fields,content_hash)
      VALUES('sirius_log',$1,'CANARY_NODE_TITLE',$2::jsonb,$3)`,
      [1000 + fid, JSON.stringify({ field_sirius_category: category, field_sirius_log_handler: [1], field_sirius_attachments: [{ fid }] }), `hash-${fid}`]);
    await q("UPDATE s1_staging.file_inventory_evidence SET row_count=(SELECT count(*) FROM s1_staging.raw_file_managed)");
    if (bytes !== null) await writeFile(`${root}/archive/private/CANARY_URI_${fid}`, bytes);
  }
  await add(80, { bytes: null, timestamp: Math.floor(Date.now() / 1000) });
  await add(81, { bytes: null });
  await add(82, { uri: "temporary://CANARY_URI_MISSING", bytes: null });
  await add(83, { bytes: "synthetic-long" });
  r = await run(["--max-bytes", "9", "--allow-rejects", "bytes_missing,too_large"]);
  assert.equal(r.detail.bytes_pending, 1); assert.equal(r.rejectGate.counts.bytes_missing, 2);
  assert.equal(r.rejectGate.counts.too_large, 1); assert.equal(r.verify.failures, 0);
  await q("DELETE FROM s1_staging.records WHERE nid BETWEEN 1080 AND 1083");
  // The full candidate set remains present under a new-write limit.
  await add(84); await add(85);
  r = await run(["--limit", "1"]); assert.equal(r.summary.created, 1); assert.equal(r.detail.limited, 1);
  r = await run(); assert.equal(r.summary.created, 1);
  // A committed create followed by a mapping failure must keep bytes for adoption.
  await add(86);
  await q(`CREATE FUNCTION fixture_map_failure() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.entity='file' AND NEW.s1_id=86 THEN RAISE EXCEPTION 'CANARY_MAPPING_FAILURE'; END IF; RETURN NEW; END $$`);
  await q("CREATE TRIGGER fixture_map_failure BEFORE INSERT ON s1_staging.id_map FOR EACH ROW EXECUTE FUNCTION fixture_map_failure()");
  r = await run(["--allow-rejects", "create_failed"]); assert.equal(r.rejectGate.counts.create_failed, 1);
  assert.equal((await q("SELECT count(*)::int n FROM files WHERE metadata->'s1'->>'fid'='86'")).rows[0].n, 1);
  await q("DROP TRIGGER fixture_map_failure ON s1_staging.id_map");
  r = await run(); assert.equal(r.detail.archiveGets, 0); assert.ok(r.findings.some(f => f.kind === "mapping_repaired"));
  // Terminate both the dedicated lock and an active mapping connection after
  // the file transaction committed. The next run must adopt, not duplicate.
  await add(89);
  await q(`CREATE FUNCTION fixture_disconnect() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.entity='file' AND NEW.s1_id=89 THEN
      PERFORM pg_terminate_backend(pid) FROM pg_locks
        WHERE locktype='advisory' AND granted AND objid=(hashtext('s1-files')::bigint & 4294967295);
      PERFORM pg_terminate_backend(pg_backend_pid());
    END IF; RETURN NEW; END $$`);
  await q("CREATE TRIGGER fixture_disconnect BEFORE INSERT ON s1_staging.id_map FOR EACH ROW EXECUTE FUNCTION fixture_disconnect()");
  const disconnected = spawnSync("node", ["--import", "tsx", migrationScriptPath("load-files.ts"),
    "--archive-directory", `${root}/archive`, "--migration-mode"], { env, encoding: "utf8", timeout: 180000 });
  assert.equal(disconnected.status, 1);
  assert.equal(disconnected.signal, null);
  // Existing startup notice is informational, not a driver failure.
  const failureLines = disconnected.stderr.trim().split("\n")
    .filter(line => !line.startsWith("storage-operation logging SUPPRESSED for this run (default)"));
  assert.deepEqual(failureLines, ["s1-files failed: database_connection_lost"]);
  assert.ok(!/57P01|terminating connection|Unhandled|Error:| at .*:\d+:\d+/.test(disconnected.stdout));
  await q("DROP TRIGGER fixture_disconnect ON s1_staging.id_map");
  r = await run();
  assert.ok(r.findings.some(f => f.kind === "mapping_repaired" && f.s1Id === 89));
  assert.equal((await q("SELECT count(*)::int n FROM entity_files WHERE data->>'s1Fid'='89'")).rows[0].n, 1);
  // Row-transaction failure rolls back both rows and compensates uploaded bytes.
  await add(87);
  const objectCountBeforeRollback = (await readdir(`${root}/destination`, { recursive: true, withFileTypes: true })).filter(e => e.isFile()).length;
  await q(`CREATE FUNCTION fixture_attachment_failure() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.data->>'s1Fid'='87' THEN RAISE EXCEPTION 'CANARY_ATTACHMENT_FAILURE'; END IF; RETURN NEW; END $$`);
  await q("CREATE TRIGGER fixture_attachment_failure BEFORE UPDATE ON entity_files FOR EACH ROW EXECUTE FUNCTION fixture_attachment_failure()");
  r = await run(["--allow-rejects", "create_failed"]); assert.equal(r.rejectGate.counts.create_failed, 1);
  assert.equal((await q("SELECT count(*)::int n FROM files WHERE metadata->'s1'->>'fid'='87'")).rows[0].n, 0);
  assert.equal((await readdir(`${root}/destination`, { recursive: true, withFileTypes: true })).filter(e => e.isFile()).length, objectCountBeforeRollback);
  await q("DROP TRIGGER fixture_attachment_failure ON entity_files");
  r = await run(); assert.equal(r.summary.created, 1);
  await add(88, { bytes: null });
  await mkdir(`${root}/archive/private/CANARY_URI_88`);
  r = await run(["--allow-rejects", "archive_head_failed"]);
  assert.equal(r.rejectGate.counts.archive_head_failed, 1);
  assert.equal(r.rejectGate.counts.bytes_missing, undefined);
  await q("DELETE FROM s1_staging.records WHERE nid=1088");
  // Exercise real worker/contact resolution rather than only pure precedence.
  await q("INSERT INTO contacts(id,display_name) VALUES ('ambiguous-contact','Synthetic Ambiguous')");
  await q("INSERT INTO workers(id,contact_id,sirius_id) VALUES ('ambiguous-a','ambiguous-contact','701'),('ambiguous-b','ambiguous-contact','702')");
  await q(`INSERT INTO s1_staging.records(bundle,nid,fields) VALUES
    ('sirius_contact',600,'{}'),('sirius_contact',601,'{}'),
    ('sirius_worker',602,'{}'),('sirius_payment',603,'{}'),('grievance_shop',604,'{}')`);
  await q(`INSERT INTO s1_staging.id_map(entity,s1_id,s2_id,loader) VALUES
    ('contact',600,'contact-a','fixture'),('contact',601,'ambiguous-contact','fixture')`);
  for (const [fid, handler] of [[90,600],[91,601],[92,602],[93,603],[94,604]]) {
    await add(fid);
    await q("UPDATE s1_staging.records SET fields=jsonb_set(fields,'{field_sirius_log_handler}',$2::jsonb) WHERE nid=$1",
      [1000 + fid, JSON.stringify([handler])]);
  }
  await add(95, { category: "trust:election_wizard" });
  await q(`UPDATE s1_staging.records SET fields=fields || $1::jsonb WHERE nid=1095`, [JSON.stringify({
    field_sirius_log_handler: [], field_sirius_type: "draft",
    field_sirius_json: JSON.stringify({ wizard: { trust_election: { policy: { worker_nid: 4 },
      documents: { 95: { relationship_nid: 999 } } } } }),
  })]);
  await add(96, { category: "CANARY_UNRULED_CATEGORY" });
  r = await run(["--allow-rejects", "worker_ambiguous,worker_unmapped,payment_unmapped,employer_unmapped,category_unruled"]);
  assert.equal(r.summary.created, 2);
  for (const reason of ["worker_ambiguous", "worker_unmapped", "payment_unmapped", "employer_unmapped", "category_unruled"]) {
    assert.equal(r.rejectGate.counts[reason], 1);
  }
  assert.deepEqual((await q("SELECT data->>'s1WizardStatus' status,data->>'s1RelationshipNid' relationship FROM entity_files WHERE data->>'s1Fid'='95'")).rows[0],
    { status: "draft", relationship: "999" });
  await q("DELETE FROM s1_staging.records WHERE nid IN (1091,1092,1093,1094,1096)");
  // Malformed records reject independently; a healthy candidate still loads.
  for (const fid of [200,201,202,203,204,205,206,207,208]) await add(fid);
  for (const [fid, category] of [[200,"material"],[201,"trust:election_wizard"]]) {
    await q(`UPDATE s1_staging.records SET fields=fields || $2::jsonb WHERE nid=$1`,
      [1000 + fid, JSON.stringify({ field_sirius_category: category, field_sirius_json: "CANARY_INVALID_JSON" })]);
  }
  const merge = async (nid, from, handlers, invalidJson = false) => q(
    "INSERT INTO s1_staging.records(bundle,nid,fields) VALUES('sirius_log',$1,$2::jsonb)", [
      nid, JSON.stringify({ field_sirius_category: "sirius_worker", field_sirius_type: "merge",
        field_sirius_log_handler: handlers, field_sirius_json: invalidJson ? "CANARY_MERGE_JSON" : JSON.stringify({ nid: from }) }),
    ]);
  await merge(2000, 700, []); // Malformed edge, known from.
  await merge(2001, 701, [1]); await merge(2002, 701, [4]); // Conflict.
  await merge(2003, 702, [703]); await merge(2004, 703, [702]); // Cycle.
  await merge(2005, 704, [700]); // Upstream dependency on a malformed edge.
  await merge(2006, 705, [1], true); // Unreadable from: count only, no guessed nid.
  await q("INSERT INTO contacts(id,display_name) VALUES('contact-missing-fixture','Synthetic')");
  await q("INSERT INTO workers(id,contact_id) VALUES('worker-missing-fixture','contact-missing-fixture')");
  await q("INSERT INTO s1_staging.records(bundle,nid,fields) VALUES('sirius_worker',706,'{}')");
  await q("INSERT INTO s1_staging.id_map(entity,s1_id,s2_id,loader) VALUES('worker',706,'worker-missing-fixture','fixture')");
  for (const [fid, handler] of [[202,700],[203,701],[204,702],[205,704],[206,706]]) {
    await q("UPDATE s1_staging.records SET fields=jsonb_set(fields,'{field_sirius_log_handler}',$2::jsonb) WHERE nid=$1",
      [1000 + fid, JSON.stringify([handler])]);
  }
  r = await run([], 1, "loader-owner-missing");
  assert.equal(r.summary.created, 2);
  assert.equal(r.rejectGate.counts.source_json_invalid, 2);
  assert.equal(r.rejectGate.counts.merge_unresolved, 4);
  assert.equal(r.rejectGate.counts.owner_missing, 1);
  assert.deepEqual(r.findings.filter(f => f.kind === "merge_log_invalid").map(f => f.detail), [{ count: 2 }]);
  r = await run(["--allow-rejects", "source_json_invalid,merge_unresolved,owner_missing",
    "--allow-findings", `${allowed},merge_log_invalid`], 0, "loader-owner-missing");
  assert.equal(r.detail.archiveGets, 0);
  await q("DELETE FROM s1_staging.records WHERE nid BETWEEN 1200 AND 1206 OR nid BETWEEN 2000 AND 2006");
  // Preflight deletion cap applies to the whole set, before the first delete.
  for (let i = 100; i < 151; i++) await add(i);
  r = await run(); assert.equal(r.summary.created, 51);
  await q("DELETE FROM s1_staging.records WHERE nid BETWEEN 1100 AND 1150");
  r = await run([], 1); assert.equal(r.summary.deleted, 0);
  assert.ok(r.findings.some(f => f.kind === "sweep_over_limit" && f.detail.count === 51));
  r = await run(["--allow-findings", `${allowed},sweep_over_limit`]); assert.equal(r.summary.deleted, 51);
  assert.equal(await readFile(`${root}/archive/private/CANARY_URI_100`, "utf8"), "synthetic");
  assert.equal((await q("SELECT count(*)::int AS n FROM winston_logs WHERE message LIKE '%CANARY_%' OR meta::text LIKE '%CANARY_%'")).rows[0].n, 0);
  // Employer uploads (logic v2): one month with an original and its correction.
  // The employer-wizard loader converts 3000 from the first loader's shape in
  // place and creates the correction 3001 linked to it; the file loader then
  // attaches both S1 files and sets each as the wizard's upload.
  const runEmployerWizards = async (args = [], exit = 0) => {
    const resultPath = `${root}/employer-wizards.json`;
    await rm(resultPath, { force: true });
    const r = spawnSync("node", ["--import", "tsx", "scripts/s1-migration/load-employer-wizards.ts", ...args],
      { env: { ...env, S1_RESULT_JSON_PATH: resultPath }, encoding: "utf8", timeout: 180000, maxBuffer: 10 * 1024 * 1024 });
    const output = `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
    if (r.status !== exit) throw new Error(`employer-wizard loader expected ${exit}, got ${r.status}\n${output}`);
    checks++;
    return JSON.parse(await readFile(resultPath, "utf8"));
  };
  const history = (feedNid, sourceType) => JSON.stringify({ historicalEmployerUpload: { kind: "s1-employer-upload",
    version: 1, feedNid, parentNid: 3900, employerNid: 2, sourceType, sourceStatus: "complete", createdEpoch: 1600000000,
    changedEpoch: null, year: 2020, month: 9, postComplete: true, reviewComplete: true, fileAvailable: false } });
  await q("INSERT INTO s1_staging.records(bundle,nid,fields) VALUES('grievance_shop',2,'{}') ON CONFLICT DO NOTHING");
  await q("INSERT INTO s1_staging.records(bundle,nid,fields) VALUES('sirius_log',3900,$1::jsonb)", [JSON.stringify({
    field_sirius_category: "smf:ehrs", field_sirius_notes: "2/2020/9", field_sirius_log_handler: [2, 3000, 3001] })]);
  const feedNode = (nid, type, fid, json = "CANARY_FEED_PAYLOAD_NOT_READ") => q(`INSERT INTO s1_staging.records(bundle,nid,created,fields)
    VALUES('sirius_feed',$1,1600000000,$2::jsonb)`, [nid, JSON.stringify({ field_sirius_type: type,
      field_sirius_feed_status: "complete", field_sirius_attachments: [{ fid }], field_sirius_json: json })]);
  await feedNode(3000, "sirius_smf_feed_ehrs", 300, "{}");
  await feedNode(3001, "sirius_smf_feed_ehrs_correction", 301, "{}");
  await q(`INSERT INTO wizards(id,type,status,entity_id,data) VALUES
    ('s1-employer-upload-3000','bao_monthly_hours','completed','employer-a',$1::jsonb)`, [history(3000, "sirius_smf_feed_ehrs")]);
  await q(`INSERT INTO s1_staging.id_map(entity,s1_id,s2_id,stub,loader) VALUES
    ('s1_employer_wizard',3000,'s1-employer-upload-3000',false,'s1-employer-wizards')`);
  r = await runEmployerWizards();
  assert.deepEqual([r.summary.created, r.summary.updated, r.verify.failures], [1, 1, 0]);
  assert.deepEqual(r.detail.correctionLinks, { linked: 1, no_original: 0, several_originals: 0 });
  const wizardRow = async id => (await q(`SELECT w.type,w.status,w.current_step,w.data,wm.year,wm.month FROM wizards w
    LEFT JOIN wizard_employer_monthly wm ON wm.wizard_id=w.id WHERE w.id=$1`, [id])).rows[0];
  let original = await wizardRow("s1-employer-upload-3000");
  let correction = await wizardRow("s1-employer-upload-3001");
  assert.equal(original.data.historicalEmployerUpload, undefined);
  assert.deepEqual([original.type, original.status, original.current_step, original.year, original.month,
    original.data.s1Import.version, original.data.withholdingEnabled], ["bao_monthly_hours", "completed", "upload", 2020, 9, 2, true]);
  assert.deepEqual([correction.type, correction.status, correction.current_step, correction.data.correctsWizardId],
    ["bao_monthly_hours_correction", "completed", "upload", "s1-employer-upload-3000"]);
  r = await runEmployerWizards(); assert.equal(r.summary.unchanged, 2);
  // Traps for the file loader: 3002's id_map row points at a wizard naming
  // another feed (no wizard); 3003 has no id_map row.
  await q(`INSERT INTO wizards(id,type,status,entity_id,data) VALUES
    ('s1-employer-upload-3002','bao_monthly_hours','completed','employer-a',$1::jsonb)`, [history(9999, "sirius_smf_feed_ehrs")]);
  await q(`INSERT INTO s1_staging.id_map(entity,s1_id,s2_id,stub,loader) VALUES
    ('s1_employer_wizard',3002,'s1-employer-upload-3002',false,'s1-employer-wizards')`);
  // The two upload files are real CSVs so both records can run to Preview.
  const csv = "ssn,firstName,lastName,dateOfBirth,employmentStatus,numberOfHours,phoneNumber,addressLine1,city,state,postalCode\n" +
    "700-62-0001,Synthetic,Fixture,1985-06-08,Active,120,5550100,1 Test Street,Test City,MN,55401\n";
  const rawFile = async (fid, mime = "text/csv", ext = "csv") => {
    const body = fid === 300 || fid === 301 ? csv : "synthetic";
    await q(`INSERT INTO s1_staging.raw_file_managed(fid,uid,filename,uri,filemime,filesize,status,timestamp,content_hash)
      VALUES($1,8,$2,$3,$4,$5,1,1600000000,$6)`, [fid, `CANARY_FILENAME_UPLOAD.${ext}`, `private://CANARY_URI_${fid}`, mime, Buffer.byteLength(body), `hash-${fid}`]);
    await writeFile(`${root}/archive/private/CANARY_URI_${fid}`, body);
  };
  for (const fid of [300, 301, 302, 303, 310, 311, 312, 320, 321]) await rawFile(fid);
  await rawFile(330, "application/pdf", "pdf");
  await q("UPDATE s1_staging.file_inventory_evidence SET row_count=(SELECT count(*) FROM s1_staging.raw_file_managed)");
  await feedNode(3002, "sirius_smf_feed_ehrs", 302);
  await feedNode(3003, "complete", 303);
  const feedLogNode = (nid, category, handler, fid) => q("INSERT INTO s1_staging.records(bundle,nid,fields) VALUES('sirius_log',$1,$2::jsonb)",
    [nid, JSON.stringify({ field_sirius_category: category, field_sirius_log_handler: [handler], field_sirius_attachments: [{ fid }] })]);
  await feedLogNode(3100, "feed:prior", 3000, 310);
  await feedLogNode(3101, "feed:prior", 3000, 300); // Same fid as the feed's own file.
  await feedLogNode(3102, "feed:prior", 3001, 311);
  await feedLogNode(3103, "auditlog", 3000, 312);
  // An unusable wizard area stops the loader before any write.
  const configRow = (await q("SELECT value FROM variables WHERE name='entity_files_config'")).rows[0].value;
  const { wizard: _wizardArea, ...withoutWizard } = configRow;
  await q("UPDATE variables SET value=$1::jsonb WHERE name='entity_files_config'", [JSON.stringify(withoutWizard)]);
  const unusableSnapshot = await snapshot();
  await refuse([]);
  assert.equal(await snapshot(), unusableSnapshot);
  await q("UPDATE variables SET value=$1::jsonb WHERE name='entity_files_config'", [JSON.stringify(configRow)]);
  const wizardRows = async () => JSON.stringify((await q("SELECT * FROM wizards ORDER BY id")).rows);
  const wizardsBefore = await wizardRows();
  r = await run(["--dry-run"]);
  assert.equal(r.detail.contextCounts.wizard, 4);
  assert.equal(r.detail.same_file_on_wizard, 1);
  assert.deepEqual(r.detail.archive_only_feed_no_wizard, { total: 2, byFeedType: { sirius_smf_feed_ehrs: 1, complete: 1 } });
  assert.deepEqual(r.detail.wizardExtensionCounts, { csv: 4 });
  assert.deepEqual(r.detail.uploadPointer.file_not_runnable, {});
  assert.equal(await wizardRows(), wizardsBefore);
  assert.equal(r.rejectGate.counts.duplicate_fid, undefined);
  r = await run();
  assert.equal(r.summary.created, 4); assert.equal(r.verify.failures, 0);
  assert.equal(r.detail.uploadPointer.set, 2);
  const attached = async () => (await q(`SELECT e.id,e.entity_id,e.file_id,e.data,t.name AS type,f.entity_type,f.uploaded_at,f.file_name
    FROM entity_files e JOIN files f ON f.id=e.file_id LEFT JOIN options_file_type t ON t.id=e.type_id
    WHERE e.context_id='wizard' ORDER BY (e.data->>'s1Fid')::int`)).rows;
  let rows = await attached();
  assert.deepEqual(rows.map(x => [x.data.s1Fid, x.entity_id, x.type, x.data.s1Role, x.data.s1SourceType]), [
    [300, "s1-employer-upload-3000", "Employer Upload File", "current", "sirius_smf_feed_ehrs"],
    [301, "s1-employer-upload-3001", "Employer Upload File", "current", "sirius_smf_feed_ehrs_correction"],
    [310, "s1-employer-upload-3000", "Employer Upload Prior File", "prior", "sirius_smf_feed_ehrs"],
    [311, "s1-employer-upload-3001", "Employer Upload Prior File", "prior", "sirius_smf_feed_ehrs_correction"],
  ]);
  assert.deepEqual(rows[2].data, { s1Fid: 310, s1SourceNid: 3100, s1FeedNid: 3000, s1Role: "prior",
    s1LogCategory: "feed:prior", s1SourceType: "sirius_smf_feed_ehrs" });
  for (const x of rows) {
    assert.equal(x.entity_type, "entity-files:wizard");
    assert.equal(new Date(x.uploaded_at).getTime(), 1600000000 * 1000);
  }
  // Each record's upload is its S1 current file, and it opens at Map.
  const pointerOf = async id => { const w = await wizardRow(id); return [w.data.uploadedFileId, w.data.fileName, w.current_step]; };
  assert.deepEqual(await pointerOf("s1-employer-upload-3000"), [rows[0].file_id, "CANARY_FILENAME_UPLOAD.csv", "map"]);
  assert.equal((await wizardRow("s1-employer-upload-3000")).data.columnCount, 11);
  assert.deepEqual(await pointerOf("s1-employer-upload-3001"), [rows[1].file_id, "CANARY_FILENAME_UPLOAD.csv", "map"]);
  assert.equal((await wizardRow("s1-employer-upload-3002")).data.uploadedFileId, undefined);
  // The employer-wizard loader agrees: pointer kept, nothing to change.
  r = await runEmployerWizards([], 1);
  assert.equal(r.summary.unchanged, 2);
    command("node", ["--import", "tsx", migrationScriptPath("dev/file-fixture.ts"), "wizard-access"]);
  r = await run();
  assert.equal(r.summary.created + r.summary.updated + r.summary.deleted, 0);
  assert.equal(r.detail.archiveGets, 0);
  assert.equal(r.detail.uploadPointer.already, 2);
  // S1 replaces the original's file: the old fid now survives only on its
  // feed:prior log, and the upload pointer moves to the new current file.
  await q(`UPDATE s1_staging.records SET fields=jsonb_set(fields,'{field_sirius_attachments}','[{"fid":320}]') WHERE nid=3000`);
  r = await run();
  assert.equal(r.summary.created, 1); assert.equal(r.summary.updated, 1); assert.equal(r.detail.archiveGets, 1);
  assert.equal(r.detail.uploadPointer.moved, 1);
  const moved = (await attached()).find(x => x.data.s1Fid === 300);
  assert.equal(moved.id, rows[0].id);
  assert.deepEqual([moved.entity_id, moved.type, moved.data.s1Role, moved.data.s1SourceNid],
    ["s1-employer-upload-3000", "Employer Upload Prior File", "prior", 3101]);
  const current320 = (await attached()).find(x => x.data.s1Fid === 320);
  assert.equal(current320.data.s1Role, "current");
  assert.deepEqual(await pointerOf("s1-employer-upload-3000"), [current320.file_id, "CANARY_FILENAME_UPLOAD.csv", "map"]);
  r = await run(); assert.equal(r.summary.created + r.summary.updated + r.summary.deleted, 0);
  // Put 300 back as the original's upload, then run both records Map → Preview.
  await q(`UPDATE s1_staging.records SET fields=jsonb_set(fields,'{field_sirius_attachments}','[{"fid":300}]') WHERE nid=3000`);
  r = await run(); assert.equal(r.verify.failures, 0);
  assert.equal((await pointerOf("s1-employer-upload-3000"))[0], (await attached()).find(x => x.data.s1Fid === 300).file_id);
  await q("INSERT INTO options_employment_status(name,code,employed) VALUES ('Active','active',true)");
  await q("INSERT INTO options_worker_ws(name) VALUES ('Active')");
  command("node", ["--import", "tsx", "scripts/s1-migration/dev/file-fixture.ts", "wizard-preview",
    "s1-employer-upload-3000", "s1-employer-upload-3001"]);
  // Work has started on both: the file loader never moves either pointer again.
  const startedPointers = [await pointerOf("s1-employer-upload-3000"), await pointerOf("s1-employer-upload-3001")];
  await q(`UPDATE s1_staging.records SET fields=jsonb_set(fields,'{field_sirius_attachments}','[{"fid":321}]') WHERE nid=3000`);
  r = await run();
  assert.equal(r.detail.uploadPointer.s2_owned_file_changed, 1);
  assert.deepEqual([await pointerOf("s1-employer-upload-3000"), await pointerOf("s1-employer-upload-3001")], startedPointers);
  // S1 changes the correction's status after handoff: provenance refreshed, finding raised, nothing else.
  await q(`UPDATE s1_staging.records SET fields=fields||'{"field_sirius_feed_status":"draft"}'::jsonb WHERE nid=3001`);
  r = await runEmployerWizards([], 1);
  assert.deepEqual(r.findings.map(f => [f.kind, f.s1Id]), [["s2_owned_source_changed", 3001]]);
  correction = await wizardRow("s1-employer-upload-3001");
  assert.deepEqual([correction.status, correction.data.s1Import.sourceStatus], ["completed", "draft"]);
  // The finding repeats until reconciled; an operator accepts the new S1 status
  // by moving the handoff baseline, after which it stops.
  r = await runEmployerWizards([], 1);
  assert.deepEqual(r.findings.map(f => [f.kind, f.s1Id]), [["s2_owned_source_changed", 3001]]);
  await q(`UPDATE wizards SET data=jsonb_set(data,'{s1Import,handoffSourceStatus}','"draft"') WHERE id='s1-employer-upload-3001'`);
  r = await runEmployerWizards([], 1);
  assert.deepEqual(r.findings.filter(f => f.kind === "s2_owned_source_changed"), []);
  // A non-runnable S1 file is attached to a pre-handoff record but never set.
  await q(`UPDATE wizards SET data=data-'progress'-'columnMapping'-'validationResults'-'verifyNewWorkers'-'previewResults', current_step='map'
    WHERE id='s1-employer-upload-3001'`);
  await q(`UPDATE s1_staging.records SET fields=jsonb_set(fields,'{field_sirius_attachments}','[{"fid":330}]') WHERE nid=3001`);
  r = await run();
  assert.deepEqual(r.detail.uploadPointer.file_not_runnable, { pdf: 1 });
  correction = await wizardRow("s1-employer-upload-3001");
  assert.deepEqual([correction.data.uploadedFileId, correction.current_step], [undefined, "upload"]);
  console.log("Starting 15-minute lock heartbeat acceptance test; backend termination and recovery passed.");
  r = await run(["--dry-run"], 0, "loader-lock-longevity");
  assert.equal(r.verify.failures, 0);
  await writeFile(`${root}/evidence.json`, JSON.stringify({ checks, result: "PASS", scope: "isolated PostgreSQL source adapter and real target storage; local bytes only" }, null, 2));
  console.log(JSON.stringify({ result: "PASS", checks, evidence: `${root}/evidence.json` }));
} finally {
  await client?.end();
  command("pg_ctl", ["-D", `${root}/pg`, "stop", "-m", "immediate"]);
}
