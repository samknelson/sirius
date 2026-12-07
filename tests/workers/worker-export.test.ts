import type { AddressInfo } from "node:net";
import http from "node:http";
import express from "express";
import { parse } from "csv-parse/sync";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { registerWorkerExportRoute } from "../../server/modules/workers/export";
import { parseWorkerSsnFilter } from "../../server/modules/workers/ssn-filter";
import type { WorkerExportCursor, WorkerWithDetails } from "../../server/storage/workers";
import { getWorkerExportSets, resolveWorkerExportGroups } from "../../shared/worker-export";
import { SYSTEM_WORKER_ID_TYPES } from "../../shared/worker-identity";

const cardcheckFeature = vi.hoisted(() => ({ enabled: false }));
vi.mock("../../server/services/component-cache", () => ({
  isCacheInitialized: () => true,
  isComponentEnabledSync: (id: string) => id === "trust.benefits" || (id === "cardcheck" && cardcheckFeature.enabled),
}));

const batchCalls: Array<{
  params: Record<string, unknown>;
  cursor: WorkerExportCursor | null;
  limit: number;
}> = [];
const workerIdCalls: string[][] = [];
const employerIdCalls: string[][] = [];
let rows: WorkerWithDetails[] = [];
let getBatch: ReturnType<typeof vi.fn>;
let getStatusOptions: ReturnType<typeof vi.fn>;
let baseUrl = "";
let server: http.Server;
let idTypes = [{ id: "employee-id", name: "Employee ID" }];
let idValues: Array<{ workerId: string; typeId: string; value: string }> | undefined;
const sensitiveReads: boolean[] = [];
let authenticated = true;
let staff = true;
let ssnPermission = true;

function makeWorker(index: number, extra: Record<string, unknown> = {}) {
  return {
    id: `worker-${index}`,
    sirius_id: index,
    contact_id: `contact-${index}`,
    ssn: index === 1 ? "123456789" : null,
    denorm_ws_id: null,
    denorm_job_title: index === 1 ? 'Cook, "Lead"' : "Cook",
    denorm_home_employer_id: "employer-1",
    denorm_employer_ids: ["employer-1"],
    contact_name: `Family ${index}`,
    contact_email: index === 1 ? "ada@example.com" : `worker-${index}@example.com`,
    given: index === 1 ? 'Ada, "A"' : `Given ${index}`,
    middle: index === 1 ? "M" : null,
    family: index === 1 ? "Lovelace" : `Family ${index}`,
    phone_number: "555-0100",
    is_primary: true,
    address_id: null,
    address_friendly_name: null,
    address_street: index === 1 ? "1 Main\nSuite 2" : "1 Main",
    address_street2: "Unit 4B",
    address_city: "London",
    address_state: "LDN",
    address_postal_code: "NW1",
    work_status_name: "Active",
    address_country: "UK",
    address_is_primary: true,
    bargaining_unit_name: "Unit A",
    benefit_types: [],
    benefit_ids: [],
    benefits: index === 1
      ? [{ id: "benefit-1", name: "Medical, Core", typeName: "Medical", typeIcon: null, color: null }]
      : [],
    denorm_ms_ids: ["member-status-1"],
    ...extra,
  } as unknown as WorkerWithDetails;
}

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  const passThrough: any = (_req: any, _res: any, next: any) => next();
  getBatch = vi.fn(async (params: Record<string, unknown>, cursor: WorkerExportCursor | null, limit: number) => {
    const offset = cursor ? Number(cursor.values[0]) : 0;
    const batchRows = rows.slice(offset, offset + limit);
    batchCalls.push({ params, cursor, limit });
    return {
      rows: batchRows,
      nextCursor: offset + batchRows.length < rows.length
        ? { values: [String(offset + batchRows.length)] }
        : null,
    };
  });

  registerWorkerExportRoute(app,
    (req, res, next) => authenticated ? next() : void res.sendStatus(401),
    permission => (req, res, next) => (permission === "staff" ? staff : ssnPermission) ? next() : void res.sendStatus(403), {
    workers: { getWorkersForExportBatch: getBatch as any },
    workerIds: {
      getExportIdTypes: vi.fn(async () => idTypes),
      getWorkerIdsForExport: vi.fn(async (ids: string[], _types, sensitive = false) => {
        sensitiveReads.push(sensitive);
        workerIdCalls.push(ids);
        return idValues ?? ids.map((workerId) => ({
          workerId,
          typeId: "employee-id",
          value: `E-${workerId}`,
        }));
      }),
    },
    employers: {
      getByIds: vi.fn(async (ids: string[]) => {
        employerIdCalls.push(ids);
        return ids.map((id) => ({
          id,
          name: "Acme, Inc.",
          siriusId: null,
          isActive: true,
          typeId: null,
          industryId: null,
          denormPolicyId: null,
          businessCalendarId: null,
        }));
      }),
    },
    cardchecks: {
      getLatestSignedDatesByWorkerIds: async (ids: string[]) =>
        ids.includes("worker-1") ? [{ workerId: "worker-1", signedDate: "2026-06-15" }] : [],
    },
    emailOptins: { getEmailOptinsByEmails: async () => new Map([
      ["in@example.invalid", { optin: true } as any], ["out@example.invalid", { optin: false } as any],
    ]) },
    smsOptins: { getSmsOptinsByPhoneNumbers: async () => new Map([
      ["+12025550101", { optin: true } as any], ["+12025550102", { optin: false } as any],
    ]) },
    getMemberStatusOptions: getStatusOptions = vi.fn(async () => [
      { id: "member-status-1", name: "Good Standing" },
    ]),
  });

  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

beforeEach(() => {
  authenticated = true;
  staff = true;
  ssnPermission = true;
  idTypes = [{ id: "employee-id", name: "Employee ID" }];
  idValues = undefined;
  sensitiveReads.length = 0;
  cardcheckFeature.enabled = false;
  rows = [];
  batchCalls.length = 0;
  workerIdCalls.length = 0;
  employerIdCalls.length = 0;
  getBatch.mockReset();
  getStatusOptions.mockReset();
  getStatusOptions.mockResolvedValue([{ id: "member-status-1", name: "Good Standing" }]);
  getBatch.mockImplementation(async (params: Record<string, unknown>, cursor: WorkerExportCursor | null, limit: number) => {
    const offset = cursor ? Number(cursor.values[0]) : 0;
    const batchRows = rows.slice(offset, offset + limit);
    batchCalls.push({ params, cursor, limit });
    return {
      rows: batchRows,
      nextCursor: offset + batchRows.length < rows.length
        ? { values: [String(offset + batchRows.length)] }
        : null,
    };
  });
});

describe("GET /api/workers/export", () => {
  it("requires authentication and staff for metadata and downloads, retaining the extra SSN-search permission", async () => {
    for (const path of ["/api/workers/export-sets", "/api/workers/export"]) {
      authenticated = false;
      expect((await fetch(baseUrl + path)).status).toBe(401);
      authenticated = true;
      staff = false;
      expect((await fetch(baseUrl + path)).status).toBe(403);
      staff = true;
    }
    ssnPermission = false;
    const search = await fetch(`${baseUrl}/api/workers/export`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ssn: "6789" }),
    });
    expect(search.status).toBe(403);
    // Sensitive export choice remains staff-owned, not a new permission.
    const download = await fetch(`${baseUrl}/api/workers/export?groups=sensitive`);
    expect(download.status).toBe(200);
    await download.text();
  });
  it("validates ordered groups and legacy defaults without implicit sensitive consent", () => {
    const available = getWorkerExportSets([], SYSTEM_WORKER_ID_TYPES);
    expect(available.find(set => set.id === "identity")!.columns.every(col => !col.key.startsWith("identifier:"))).toBe(true);
    expect(available.find(set => set.id === "sensitive")!.defaultChecked).toBe(false);
    expect(resolveWorkerExportGroups(undefined, available)).toEqual(["identity", "contact", "employment", "membership"]);
    expect(resolveWorkerExportGroups(["membership", "contact", "membership"], available)).toEqual(["identity", "contact", "membership"]);
    for (const invalid of [[], {}, true, ["benefits"], ["unknown"], ["contact", 1]]) {
      expect(() => resolveWorkerExportGroups(invalid, available)).toThrow();
    }
    expect(resolveWorkerExportGroups(undefined, getWorkerExportSets(["trust.benefits"], []), true)).toContain("benefits");
  });

  it("keeps identically named ID columns and fixed headings independent, preserving multiple values", async () => {
    idTypes = [{ id: "a", name: "SSN" }, { id: "b", name: "First Name" }, { id: "c", name: "First Name" }];
    idValues = [
      { workerId: "worker-1", typeId: "a", value: "non-sensitive-id" },
      { workerId: "worker-1", typeId: "b", value: "B1" },
      { workerId: "worker-1", typeId: "b", value: "B2" },
      { workerId: "worker-1", typeId: "c", value: "C" },
    ];
    rows = [makeWorker(1)];
    const response = await fetch(`${baseUrl}/api/workers/export?groups=identity`);
    const parsed: string[][] = parse(await response.text());
    expect(parsed[0].slice(-3)).toEqual(["SSN", "First Name", "First Name"]);
    expect(parsed[1].slice(-3)).toEqual(["non-sensitive-id", "B1; B2", "C"]);
    expect(parsed[1][1]).toBe('Ada, "A"');
    expect(employerIdCalls).toEqual([]);
    expect(getStatusOptions).not.toHaveBeenCalled();
  });

  it("requires sensitive opt-in for every system SSN/tax ID and suppresses all on SSN searches", async () => {
    // Deliberately return sensitive metadata even when the storage was asked
    // not to; the shared contract must not let it bypass Identity.
    idTypes = SYSTEM_WORKER_ID_TYPES.map(type => ({ id: type.id, name: type.name }));
    idValues = SYSTEM_WORKER_ID_TYPES.map(type => ({ workerId: "worker-1", typeId: type.id, value: "999887777" }));
    rows = [makeWorker(1)];
    for (const suffix of ["", "?groups=identity", "?groups=contact"]) {
      const response = await fetch(`${baseUrl}/api/workers/export${suffix}`);
      const text = await response.text();
      expect(text).not.toContain("123-45-6789");
      expect(text).not.toContain("999887777");
      expect(batchCalls.at(-1)!.params.includeSensitive).toBe(false);
    }
    const explicit = await fetch(`${baseUrl}/api/workers/export?groups=sensitive`);
    const csv = await explicit.text();
    expect(csv).toContain("123-45-6789");
    expect(csv).toContain("999887777");
    expect(batchCalls.at(-1)!.params.includeSensitive).toBe(true);
    const secure = await fetch(`${baseUrl}/api/workers/export`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ssn: "6789", groups: ["sensitive"] }),
    });
    const suppressed = await secure.text();
    expect(suppressed).not.toContain("SSN");
    expect(suppressed).not.toContain("Tax ID");
    expect(suppressed).not.toContain("999887777");
    expect(sensitiveReads).toEqual([false, false, false, true, false]);
  });

  it("rejects unavailable groups before CSV headers and omits disabled unit and card output", async () => {
    const response = await fetch(`${baseUrl}/api/workers/export?groups=wrong`);
    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(getBatch).not.toHaveBeenCalled();
    const metadata = await (await fetch(`${baseUrl}/api/workers/export-sets`)).json();
    const membership = metadata.find((set: any) => set.id === "membership");
    expect(membership.columns).toEqual([{ key: "Member Status", header: "Member Status" }]);
  });

  it("renders missing contact and unknown address/consent truthfully", async () => {
    rows = [makeWorker(1, { address_id: "address", address_deliverability: null }),
      makeWorker(2, { contact_email: null, phone_number: null, address_street: null }),
      makeWorker(3, { contact_email: "in@example.invalid", phone_number: "+12025550101", address_id: "a", address_deliverability: "verified" }),
      makeWorker(4, { contact_email: "out@example.invalid", phone_number: "+12025550102", address_id: "b", address_deliverability: "returned_mail" })];
    const response = await fetch(`${baseUrl}/api/workers/export?groups=contact`);
    const records = parse(await response.text(), { columns: true }) as Array<Record<string, string>>;
    expect(records[0]["Address Deliverability"]).toBe("Unknown");
    expect(records[0]["Email Opt-Out Status"]).toBe("Not Opted In");
    expect(records[0]["Text Opt-Out Status"]).toBe("Not Opted In");
    expect(records[1]["Address Deliverability"]).toBe("");
    expect(records[1]["Email Opt-Out Status"]).toBe("");
    expect(records[1]["Text Opt-Out Status"]).toBe("");
    expect(records[2]["Email Opt-Out Status"]).toBe("Opted In");
    expect(records[2]["Text Opt-Out Status"]).toBe("Opted In");
    expect(records[2]["Address Deliverability"]).toBe("Deliverable");
    expect(records[3]["Email Opt-Out Status"]).toBe("Opted Out");
    expect(records[3]["Text Opt-Out Status"]).toBe("Opted Out");
    expect(records[3]["Address Deliverability"]).toBe("Returned Mail");
  });
  it("forwards all normalized directory fields through GET and secure POST without changing streaming", async () => {
    const filters = {
      employerIds: ["A", "B"], employmentMode: "custom", employmentStatusIds: ["leave"],
      bargainingUnitIds: ["unit"], memberStatusIds: ["member"], workStatusIds: ["ws"],
      workStatusActive: "yes", benefitIds: ["medical"], representativeIds: ["official"],
      fieldRepIds: ["rep-contact"], isSteward: "yes",
    };
    const query = new URLSearchParams(Object.entries(filters).map(([key, value]) => [key, String(value)]));
    const normal = await fetch(`${baseUrl}/api/workers/export?${query}`);
    expect(normal.status).toBe(200);
    await normal.text();
    expect(batchCalls.at(-1)?.params).toMatchObject(filters);
    const secure = await fetch(`${baseUrl}/api/workers/export`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...filters, ssn: "6789" }),
    });
    expect(secure.status).toBe(200);
    const csv = await secure.text();
    expect(csv).not.toContain("SSN");
    expect(csv).not.toContain("Card Check Signature Date");
    expect(csv).toContain("Work Status");
    expect(batchCalls.at(-1)?.params).toMatchObject({ ...filters, ssnFilter: { mode: "last4", digits: "6789" } });
  });
  it("rejects invalid directory filters before starting a CSV response", async () => {
    const response = await fetch(`${baseUrl}/api/workers/export?employmentMode=invalid`);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ message: "employmentMode must be current, ever, or custom" });
    expect(getBatch).not.toHaveBeenCalled();
  });
  it("returns JSON on a metadata failure before CSV headers are sent", async () => {
    getStatusOptions.mockRejectedValueOnce(new Error("metadata unavailable"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const response = await fetch(`${baseUrl}/api/workers/export`);
      expect(response.status).toBe(500);
      expect(response.headers.get("content-type")).toContain("application/json");
      expect(await response.json()).toEqual({ message: "Failed to export workers" });
      expect(getBatch).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
  it("streams complete ordered batches with stable columns, enrichment, and CSV escaping", async () => {
    cardcheckFeature.enabled = true;
    rows = Array.from({ length: 251 }, (_, index) => makeWorker(index + 1));

    const response = await fetch(
      `${baseUrl}/api/workers/export?nameIdSearch=Ada&contactSearch=example&sortBy=firstName&sortOrder=desc&employerId=employer-1&contactStatus=has_email&includeBenefits=true`,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(response.headers.get("content-disposition")).toContain("workers_export_");

    const records = parse(await response.text(), { columns: true });
    expect(records).toHaveLength(251);
    const firstRecord = records[0] as Record<string, string>;
    const lastRecord = records[250] as Record<string, string>;
    expect(firstRecord).toMatchObject({
      "First Name": 'Ada, "A"',
      "Employee ID": "E-worker-1",
      "Member Status": "Good Standing",
      "Work Status": "Active",
      "Card Check Signature Date": "2026-06-15",
      "Employer(s)": "Acme, Inc.",
      "Current Benefits": "Medical, Core",
    });
    expect(firstRecord.Street).toBe("1 Main\nSuite 2");
    expect(firstRecord["Address Line 2"]).toBe("Unit 4B");
    expect(lastRecord["First Name"]).toBe("Given 251");
    expect(lastRecord["Card Check Signature Date"]).toBe("");
    expect(batchCalls.map((call) => call.cursor)).toEqual([
      null,
      { values: ["250"] },
    ]);
    expect(batchCalls.every((call) => call.limit === 250)).toBe(true);
    expect(batchCalls[0].params).toMatchObject({
      nameIdSearch: "Ada",
      contactSearch: "example",
      sortBy: "firstName",
      sortOrder: "desc",
      employerId: "employer-1",
      contactStatus: "has_email",
      includeBenefits: true,
    });
    expect(workerIdCalls.map((ids) => ids.length)).toEqual([250, 1]);
    expect(employerIdCalls).toEqual([["employer-1"], ["employer-1"]]);
  });

  it("completes an exact multiple without dropping the final batch", async () => {
    rows = Array.from({ length: 500 }, (_, index) => makeWorker(index + 1));

    const response = await fetch(`${baseUrl}/api/workers/export`);

    expect(response.status).toBe(200);
    expect(parse(await response.text(), { columns: true })).toHaveLength(500);
    expect(batchCalls.map((call) => call.cursor)).toEqual([
      null,
      { values: ["250"] },
    ]);
  });

  it("finishes after a slow batch and a paused download consumer", async () => {
    rows = Array.from({ length: 750 }, (_, index) => makeWorker(index + 1));
    getBatch.mockImplementation(async (_params: unknown, cursor: WorkerExportCursor | null, limit: number) => {
      const offset = cursor ? Number(cursor.values[0]) : 0;
      if (offset === 250) await new Promise(resolve => setTimeout(resolve, 35));
      const selected = rows.slice(offset, offset + limit);
      return {
        rows: selected,
        nextCursor: offset + selected.length < rows.length ? { values: [String(offset + selected.length)] } : null,
      };
    });
    const csv = await new Promise<string>((resolve, reject) => {
      http.get(`${baseUrl}/api/workers/export`, response => {
        response.pause();
        setTimeout(() => response.resume(), 40);
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => resolve(Buffer.concat(chunks).toString()));
        response.on("aborted", () => reject(new Error("download aborted")));
        response.on("error", reject);
      }).on("error", reject);
    });
    expect(parse(csv, { columns: true })).toHaveLength(750);
    expect(new Set((parse(csv, { columns: true }) as Array<Record<string, string>>).map(row => row["Employee ID"])).size).toBe(750);
  });

  it("closes a complete CSV through a short idle-timeout proxy", async () => {
    rows = Array.from({ length: 1000 }, (_, index) => makeWorker(index + 1));
    const proxy = http.createServer((request, response) => {
      const upstream = http.get(`${baseUrl}${request.url}`, upstreamResponse => {
        response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
        upstreamResponse.pipe(response);
      });
      upstream.setTimeout(500, () => upstream.destroy(new Error("idle proxy timeout")));
      upstream.on("error", () => response.destroy());
    });
    await new Promise<void>(resolve => proxy.listen(0, resolve));
    try {
      const url = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}/api/workers/export`;
      const csv = await (await fetch(url)).text();
      expect(parse(csv, { columns: true })).toHaveLength(1000);
    } finally {
      await new Promise<void>((resolve, reject) => proxy.close(error => error ? reject(error) : resolve()));
    }
  });

  it("does not request or emit benefit data when the option is absent", async () => {
    rows = [makeWorker(1)];

    const response = await fetch(`${baseUrl}/api/workers/export`);
    const csv = await response.text();

    expect(csv).not.toContain("Current Benefits");
    expect(batchCalls[0].params).toMatchObject({ includeBenefits: false });
  });

  it("ends without another database batch after the client disconnects", async () => {
    let resolveBatch!: (value: {
      rows: WorkerWithDetails[];
      nextCursor: WorkerExportCursor | null;
    }) => void;
    getBatch.mockImplementationOnce(
      () =>
        new Promise<{ rows: WorkerWithDetails[]; nextCursor: WorkerExportCursor | null }>((resolve) => {
          resolveBatch = resolve;
        }),
    );

    await new Promise<void>((resolve, reject) => {
      const request = http.get(`${baseUrl}/api/workers/export`, (response) => {
        // Headers are flushed before the first batch query. Disconnect at
        // that point, then let the in-flight read finish.
        request.destroy();
         setTimeout(
           () => resolveBatch({ rows: [makeWorker(1)], nextCursor: null }),
           25,
         );
        resolve();
        response.on("error", () => undefined);
      });
      request.on("error", (error: NodeJS.ErrnoException) => {
        if (error.code !== "ECONNRESET") reject(error);
      });
    });

    await new Promise((resolve) => setImmediate(resolve));
    expect(workerIdCalls).toHaveLength(0);
    expect(employerIdCalls).toHaveLength(0);
    expect(getBatch).toHaveBeenCalledTimes(1);
  });

  it("does not send a second response when a batch fails after streaming starts", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    getBatch.mockRejectedValueOnce(new Error("batch failed"));

    const statusCode = await new Promise<number>((resolve, reject) => {
      const request = http.get(`${baseUrl}/api/workers/export`, (response) => {
        resolve(response.statusCode ?? 0);
        response.resume();
      });
      request.on("error", reject);
    });

    await new Promise((resolve) => setImmediate(resolve));
    expect(statusCode).toBe(200);
    expect(errorSpy).toHaveBeenCalledWith(
      "Failed to export workers:",
      expect.objectContaining({ method: "GET", stage: "stream", type: "Error" }),
    );
    errorSpy.mockRestore();
  });

  it("aborts rather than completing a partially written CSV", async () => {
    rows = Array.from({ length: 500 }, (_, index) => makeWorker(index + 1));
    getBatch.mockImplementationOnce(async () => ({ rows: rows.slice(0, 250), nextCursor: { values: ["250"] } }));
    getBatch.mockRejectedValueOnce(new Error("late batch failed"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const outcome = await new Promise<string>((resolve, reject) => {
        http.get(`${baseUrl}/api/workers/export`, response => {
          response.on("data", () => undefined);
          response.on("end", () => resolve("ended"));
          response.on("aborted", () => resolve("aborted"));
          response.on("error", (error: Error) => error.message.includes("aborted") ? resolve("aborted") : reject(error));
        }).on("error", reject);
      });
      expect(outcome).toBe("aborted");
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe("SSN-filtered worker exports", () => {
  it("normalizes full and last-four input, and rejects unsupported fragments without reading rows", async () => {
    expect(parseWorkerSsnFilter(" 123-45-6789 ")).toEqual({ mode: "full", digits: "123456789" });
    expect(parseWorkerSsnFilter("67-89")).toEqual({ mode: "last4", digits: "6789" });
    for (const fragment of ["123", "12345", "12345678", "1234567890", "12x4", ""]) {
      expect(() => parseWorkerSsnFilter(fragment)).toThrow("Enter a full SSN or exactly the last four digits.");
      const response = await fetch(`${baseUrl}/api/workers/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ssn: fragment }),
      });
      expect(response.status).toBe(400);
    }
    expect(getBatch).not.toHaveBeenCalled();
  });

  it("uses a body-only filter on every export batch without exposing the matching SSN", async () => {
    rows = [makeWorker(1)];
    const response = await fetch(`${baseUrl}/api/workers/export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ssn: "123-45-6789", nameIdSearch: "Ada", includeBenefits: true }),
    });
    expect(response.status).toBe(200);
    const text = await response.text();
    const records = parse(text, { columns: true }) as Record<string, string>[];
    expect(records).toHaveLength(1);
    expect(records[0]["First Name"]).toBe('Ada, "A"');
    expect(records[0]).not.toHaveProperty("SSN");
    expect(text).not.toContain("123456789");
    expect(text).not.toContain("123-45-6789");
    expect(batchCalls[0].params).toMatchObject({
      ssnFilter: { mode: "full", digits: "123456789" },
      nameIdSearch: "Ada",
      includeBenefits: true,
    });

    const lastFour = await fetch(`${baseUrl}/api/workers/export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ssn: "6789" }),
    });
    expect(lastFour.status).toBe(200);
    expect(batchCalls.at(-1)?.params.ssnFilter).toEqual({ mode: "last4", digits: "6789" });
  });

  it("refuses query-string SSNs even on the legacy export", async () => {
    const response = await fetch(`${baseUrl}/api/workers/export?ssn=123456789`);
    expect(response.status).toBe(400);
    expect(getBatch).not.toHaveBeenCalled();
  });
});