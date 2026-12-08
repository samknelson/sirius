import { describe, expect, it } from "vitest";
import { extractLoaderErrorCode, formatLoaderAbortMessage } from "../../scripts/s1-migration/lib/loader-abort";
import { buildCandidates, mergeResolver, type Owner, type SourceNode } from "../../scripts/s1-migration/lib/file-candidates";
import { parseWorkerMergeLog } from "../../scripts/s1-migration/lib/merge-log";
import { parseMergeLog } from "../../scripts/s1-migration/lib/worker-merge-source";
import { PROFILES } from "../../scripts/s1-migration/sync-config";

describe("loader abort error-code surfacing vs. DB error redaction", () => {
  it("prints structured loader error codes after the phase", () => {
    const cases = [
      ["COBRA cases", "status options", new Error("cobra_status_unresolved:enrolled"), "cobra_status_unresolved:enrolled"],
      ["COBRA cases", "COBRA case reconciliation", new Error("cobra_cases_table_missing"), "cobra_cases_table_missing"],
      ["COBRA cases", "apply plan", new Error("cobra_empty_elections_refused:migrated=12,planned=0"), "cobra_empty_elections_refused:migrated=12,planned=0"],
      ["COBRA cases", "apply plan", new Error("cobra_mass_delete_refused:planned=30,migrated=100,limit=25"), "cobra_mass_delete_refused:planned=30,migrated=100,limit=25"],
      ["Worker merge replay", "worker merge replay", new Error("merge_log_invalid"), "merge_log_invalid"],
      ["Employer upload history", "staging and destination prerequisites", new Error("destination_employer_missing"), "destination_employer_missing"],
      ["Withheld amounts", "withheld amounts reconciliation", new Error("worker_ea_mismatch"), "worker_ea_mismatch"],
    ] as const;

    for (const [label, phase, err, expectedCode] of cases) {
      expect(extractLoaderErrorCode(err)).toBe(expectedCode);
      const msg = formatLoaderAbortMessage(label, phase, err);
      expect(msg).toContain(`${label} aborted during ${phase} (${expectedCode});`);
      expect(msg).toContain("Database messages are withheld to protect source data.");
    }
  });

  it("withholds raw database errors, SQL, PII, and non-Error throwables", () => {
    const rawErrors: unknown[] = [
      new Error('duplicate key value violates unique constraint "workers_ssn_unique" Key (ssn)=(999-00-1234) already exists.'),
      new Error("Failed query: SELECT * FROM workers WHERE ssn = $1"),
      new Error('relation "s1_staging.records" does not exist'),
      new Error("password authentication failed for user postgres"),
      new Error("cobra_cases_table_missing with extra text"),
      new Error("a".repeat(121)),
      "merge_log_invalid",
      { message: "cobra_cases_table_missing" },
    ];

    for (const err of rawErrors) {
      expect(extractLoaderErrorCode(err)).toBeNull();
      const msg = formatLoaderAbortMessage("COBRA cases", "read cases", err);
      expect(msg).toBe(
        "COBRA cases aborted during read cases; no successful result was issued. " +
        "Check the runbook prerequisites. Database messages are withheld to protect source data.",
      );
      expect(msg).not.toContain("999-00-1234");
      expect(msg).not.toContain("SELECT");
      expect(msg).not.toContain("password");
    }
  });
});

describe("synthetic fleet smoke across files, worker-merges, and withholding-allocations", () => {
  const v = (value: unknown) => [{ value }];

  it("resolves legacy and snapshot merge logs identically across all three consumers and keeps merge_log_invalid disallowed in production", () => {
    const pii = "CANARY_FLEET_SMOKE_PII_ALICE_999001111";
    const legacyRow = {
      nid: 9001, created: 1700000001, uid: 1, title: "Merge 1",
      fields: {
        field_sirius_category: v("sirius_worker"),
        field_sirius_type: v("merge"),
        field_sirius_log_handler: [{ target_id: 100 }],
        field_sirius_json: v(JSON.stringify({ nid: 101, title: pii })),
      },
    };
    const snapshotRow = {
      nid: 9002, created: 1700000002, uid: 1, title: "Merge 2",
      fields: {
        field_sirius_log_category: v("sirius_worker"),
        field_sirius_log_type: v("merge"),
        field_sirius_log_handler: [{ target_id: 100 }],
        field_sirius_json: v(JSON.stringify({
          snapshot: {
            merge: { removed_worker_nid: 102, kept_worker_nid: 100 },
            worker: { nid: 102, title: pii },
            contact: { display_name: pii, ssn: "999-00-1111" },
          },
        })),
      },
    };
    const invalidRow = {
      nid: 9003, created: 1700000003, uid: 1, title: "Bad Merge",
      fields: {
        field_sirius_log_category: v("sirius_worker"),
        field_sirius_log_type: v("merge"),
        field_sirius_log_handler: [{ target_id: 100 }],
        field_sirius_json: v(JSON.stringify({
          snapshot: {
            merge: { removed_worker_nid: 103, kept_worker_nid: 100 },
            worker: { nid: 104, title: pii },
          },
        })),
      },
    };

    const nodes: SourceNode[] = [legacyRow, snapshotRow].map((r) => ({
      nid: r.nid, bundle: "sirius_log", title: r.title, fields: r.fields,
    }));
    const invalidNode: SourceNode = {
      nid: invalidRow.nid, bundle: "sirius_log", title: invalidRow.title, fields: invalidRow.fields,
    };

    // 1. Shared parser
    expect(parseWorkerMergeLog(nodes[0])).toEqual({ ok: true, keptNid: 100, removedNid: 101, format: "legacy" });
    expect(parseWorkerMergeLog(nodes[1])).toEqual({ ok: true, keptNid: 100, removedNid: 102, format: "snapshot" });
    expect(parseWorkerMergeLog(invalidNode)).toEqual({ ok: false, reason: "merge_log_invalid" });

    // 2. worker-merges consumer
    const m1 = parseMergeLog(legacyRow);
    const m2 = parseMergeLog(snapshotRow);
    expect([m1.keptNid, m1.removedNid]).toEqual([100, 101]);
    expect([m2.keptNid, m2.removedNid]).toEqual([100, 102]);
    expect(() => parseMergeLog(invalidRow)).toThrow("merge_log_invalid");
    expect(JSON.stringify([m1, m2])).not.toContain(pii);

    // 3. files & withholding-allocations shared mergeResolver
    const validResolver = mergeResolver(nodes);
    expect(validResolver.invalidLogs).toBe(0);
    expect(validResolver(101)).toBe(100);
    expect(validResolver(102)).toBe(100);

    const owner = (nid: number): Owner => nid === 100 ? { kind: "worker", context: "worker", id: "worker-100" } : { kind: "unstaged" };
    const fileLogs: SourceNode[] = [
      {
        nid: 5001, bundle: "sirius_log", title: null,
        fields: { field_sirius_category: "comment", field_sirius_log_handler: [101], field_sirius_attachments: [{ fid: 5001 }] },
      },
      {
        nid: 5002, bundle: "sirius_log", title: null,
        fields: { field_sirius_category: "comment", field_sirius_log_handler: [102], field_sirius_attachments: [{ fid: 5002 }] },
      },
    ];
    const candidates = buildCandidates(fileLogs, owner, validResolver);
    expect(candidates.map((c) => [c.fid, c.ownerId, c.reason])).toEqual([
      [5001, "worker-100", undefined],
      [5002, "worker-100", undefined],
    ]);
    expect(JSON.stringify(candidates)).not.toContain(pii);

    const withInvalid = mergeResolver([...nodes, invalidNode]);
    expect(withInvalid.invalidLogs).toBe(1);

    // 4. Production profile must keep merge_log_invalid disallowed.
    expect(PROFILES.production.dailyAllowedFindings).not.toContain("merge_log_invalid");
    expect(PROFILES.production.steps.files?.allowFindings ?? []).not.toContain("merge_log_invalid");
    expect(PROFILES.production.steps["worker-merges"]?.allowRejects ?? []).not.toContain("merge_log_invalid");
  });
});
