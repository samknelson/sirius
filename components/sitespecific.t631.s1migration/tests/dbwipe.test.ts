import { describe, expect, it } from "vitest";
import {
  buildWipeOrder,
  isProtectedTable,
  type ForeignKeyEdge,
} from "../server/plugins/system/oneoff/plugins/dbwipe";

describe("sitespecific.t631.s1migration dbwipe planner", () => {
  it("orders FK children strictly before parents, including RESTRICT chains", () => {
    const tables = [
      "contacts",
      "workers",
      "employers",
      "companies",
      "employer_companies",
      "facilities",
      "dispatch_jobs",
      "dispatches",
      "sitespecific_t631_job_interviews",
      "edls_sheets",
      "edls_crews",
      "edls_assignments",
      "edls_future_custom_table",
      "worker_edls",
      "ledger_payments",
      "winston_logs",
    ];
    const fks: ForeignKeyEdge[] = [
      { childTable: "workers", parentTable: "contacts", deleteAction: "c" },
      { childTable: "facilities", parentTable: "contacts", deleteAction: "r" },
      { childTable: "employer_companies", parentTable: "companies", deleteAction: "c" },
      { childTable: "employer_companies", parentTable: "employers", deleteAction: "c" },
      { childTable: "dispatch_jobs", parentTable: "employers", deleteAction: "c" },
      { childTable: "dispatches", parentTable: "dispatch_jobs", deleteAction: "c" },
      { childTable: "dispatches", parentTable: "workers", deleteAction: "c" },
      { childTable: "sitespecific_t631_job_interviews", parentTable: "dispatch_jobs", deleteAction: "c" },
      { childTable: "sitespecific_t631_job_interviews", parentTable: "workers", deleteAction: "c" },
      { childTable: "edls_sheets", parentTable: "employers", deleteAction: "c" },
      { childTable: "edls_crews", parentTable: "edls_sheets", deleteAction: "c" },
      { childTable: "edls_assignments", parentTable: "edls_crews", deleteAction: "r" },
      { childTable: "edls_assignments", parentTable: "workers", deleteAction: "c" },
      { childTable: "worker_edls", parentTable: "workers", deleteAction: "c" },
      { childTable: "ledger_payments", parentTable: "workers", deleteAction: "r" },
    ];

    const order = buildWipeOrder(tables, fks);
    const pos = (t: string) => order.indexOf(t);

    expect(order).toContain("edls_future_custom_table");
    expect(order).toContain("sitespecific_t631_job_interviews");
    expect(order).toContain("winston_logs");
    expect(pos("edls_assignments")).toBeLessThan(pos("edls_crews"));
    expect(pos("edls_crews")).toBeLessThan(pos("edls_sheets"));
    expect(pos("edls_sheets")).toBeLessThan(pos("employers"));
    expect(pos("ledger_payments")).toBeLessThan(pos("workers"));
    expect(pos("workers")).toBeLessThan(pos("contacts"));
    expect(pos("facilities")).toBeLessThan(pos("contacts"));
    expect(pos("sitespecific_t631_job_interviews")).toBeLessThan(pos("dispatch_jobs"));
    expect(pos("dispatch_jobs")).toBeLessThan(pos("employers"));
    expect(pos("employer_companies")).toBeLessThan(pos("companies"));
    expect(pos("employer_companies")).toBeLessThan(pos("employers"));
  });

  it("never includes protected auth, option, or configuration tables", () => {
    const protectedSamples = [
      "users",
      "roles",
      "user_roles",
      "auth_identities",
      "sessions",
      "variables",
      "plugin_configs",
      "plugin_configs_charge",
      "options_edls_show_status",
      "options_edls_tasks",
      "options_worker_ms",
      "ledger_accounts",
      "job_runs",
      "ws_clients",
    ];
    for (const table of protectedSamples) {
      expect(isProtectedTable(table), table).toBe(true);
    }

    const order = buildWipeOrder(
      ["employers", "workers", ...protectedSamples],
      [{ childTable: "plugin_configs_charge", parentTable: "employers", deleteAction: "c" }],
    );
    expect(order).toEqual(["employers", "workers"]);
  });

  it("ignores SET NULL foreign keys when expanding transitive children", () => {
    const order = buildWipeOrder(
      ["contacts", "sitespecific_btu_regions"],
      [{ childTable: "sitespecific_btu_regions", parentTable: "contacts", deleteAction: "n" }],
    );
    expect(order).toEqual(["contacts"]);
  });
});
