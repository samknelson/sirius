import type { Express, RequestHandler } from "express";
import { stringify } from "csv-stringify/sync";
import type { EmployerStorage } from "../../storage/employers/employers";
type CardcheckStorage = { getLatestSignedDatesByWorkerIds: (ids: string[]) => Promise<Array<{ workerId: string; signedDate: string | null }>> };
import type {
  WorkerIdStorage,
  ShowOnListsIdType,
} from "../../storage/workers/ids";
import type {
  WorkerStorage,
  WorkerWithDetails,
  WorkerExportCursor,
  WorkerExportBatch,
} from "../../storage/workers";
import { buildContentDisposition } from "../../utils/content-disposition";
import {
  isCacheInitialized,
  isComponentEnabledSync,
} from "../../services/component/cache";
import { parseWorkerSsnFilter, WorkerSsnFilterError } from "./ssn-filter";
import { WorkerDirectoryFilterError } from "@shared/worker-directory-filters";
import { getWorkerExportSets, resolveWorkerExportGroups, WorkerExportGroupError, type WorkerExportGroup } from "@shared/worker-export";
import { isSystemWorkerIdType } from "@shared/worker-identity";
import type { CommEmailOptinStorage, CommSmsOptinStorage } from "../../storage/comm";
import { parseWorkersWithDetailsFilters } from "./directory-filters";
import { toPublicWorkerListRow } from "../../storage/workers/row-projection";
import { normalizeWorkerFilterExtensions } from "../../storage/workers/query-extensions";
import { getWorkerExportPlan, type WorkerExportColumn } from "./export-extensions";

export interface WorkerExportDependencies {
  workers: Pick<WorkerStorage, "getWorkersForExportBatch">;
  workerIds: Pick<
    WorkerIdStorage,
    "getExportIdTypes" | "getWorkerIdsForExport"
  >;
  employers: Pick<EmployerStorage, "getByIds">;
  getMemberStatusOptions: () => Promise<Array<{ id: string; name: string }>>;
  cardchecks: Pick<CardcheckStorage, "getLatestSignedDatesByWorkerIds">;
  emailOptins: Pick<CommEmailOptinStorage, "getEmailOptinsByEmails">;
  smsOptins: Pick<CommSmsOptinStorage, "getSmsOptinsByPhoneNumbers">;
}

const EXPORT_BATCH_SIZE = 250;
const EXPORT_STAGE_TIMEOUT_MS = 90_000;

function withExportTimeout<T>(
  promise: Promise<T>,
  stage: string,
  onTimeout?: () => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => {
        onTimeout?.();
        reject(new Error(`Worker export ${stage} timed out`));
      },
      EXPORT_STAGE_TIMEOUT_MS,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function workerToCsvRow(
  worker: Omit<WorkerWithDetails, "ssn"> & { ssn?: string | null },
  showOnListsTypes: ShowOnListsIdType[],
  workerIdMap: Map<string, Map<string, string>>,
  employerNameMap: Map<string, string>,
  memberStatusNameMap: Map<string, string>,
  includeBenefits: boolean,
  includeSsn: boolean,
  cardcheckDates: Map<string, string | null> | null,
  emailOptins: Map<string, { optin: boolean }>,
  smsOptins: Map<string, { optin: boolean }>,
): Record<string, string> {
  const row: Record<string, string> = {
    "Display Name": worker.contact_name || "",
    "Sirius ID": String(worker.sirius_id ?? ""),
    "First Name": worker.given || "",
    "Middle Name": worker.middle || "",
    "Last Name": worker.family || "",
  };
  if (includeSsn) {
    const rawSsn = (worker as { ssn?: string | null }).ssn;
    const digits = rawSsn ? rawSsn.replace(/\D/g, "") : "";
    row.SSN = digits.length === 9 ? `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}` : (rawSsn || "");
  }

  for (const idType of showOnListsTypes) {
    row[`identifier:${idType.id}`] = workerIdMap.get(worker.id)?.get(idType.id) || "";
  }

  row["Job Title"] = worker.denorm_job_title || "";
  row["Bargaining Unit"] = (worker as any).bargaining_unit_name || "";

  const memberStatusIds: string[] = (worker as any).denorm_ms_ids || [];
  row["Member Status"] = memberStatusIds
    .map((id) => memberStatusNameMap.get(id))
    .filter((name): name is string => !!name)
    .join("; ");

  if (cardcheckDates) {
    row["Card Check Signature Date"] = cardcheckDates.get(worker.id) || "";
  }
  row["Work Status"] = worker.work_status_name || "";

  const employerIds: string[] = (worker as any).denorm_employer_ids || [];
  row["Employer(s)"] = employerIds
    .map((id) => employerNameMap.get(id))
    .filter((name): name is string => !!name)
    .join("; ");

  row.Street = worker.address_street || "";
  row["Address Line 2"] = worker.address_street2 || "";
  row.City = worker.address_city || "";
  row.State = worker.address_state || "";
  row["Postal Code"] = worker.address_postal_code || "";
  row.Country = worker.address_country || "";
  row.Email = worker.contact_email || "";
  row["Phone Number"] = worker.phone_number || "";
  const consent = (value: string | null, records: Map<string, { optin: boolean }>) =>
    !value?.trim() ? "" : !records.has(value) ? "Not Opted In" : records.get(value)!.optin ? "Opted In" : "Opted Out";
  row["Email Opt-Out Status"] = consent(worker.contact_email, emailOptins);
  row["Text Opt-Out Status"] = consent(worker.phone_number, smsOptins);
  // Destination statuses are richer than the source's deliverable/undeliverable.
  const addressStatuses: Record<string, string> = {
    verified: "Deliverable", undeliverable: "Undeliverable", vacant: "Vacant", returned_mail: "Returned Mail",
  };
  row["Address Deliverability"] = !worker.address_id ? "" :
    addressStatuses[worker.address_deliverability ?? ""] ?? "Unknown";

  return row;
}

const exportComponents = () => ["trust.benefits", "bargainingunits", "cardcheck"]
  .filter(id => isCacheInitialized() && isComponentEnabledSync(id));

export function registerWorkerExportRoute(
  app: Express,
  requireAuth: RequestHandler,
  requirePermission: (permissionKey: string) => RequestHandler,
  dependencies: WorkerExportDependencies,
): void {
  app.get("/api/workers/export-sets", requireAuth, requirePermission("staff"), async (_req, res) => {
    try {
      const types = await withExportTimeout(dependencies.workerIds.getExportIdTypes(true), "export metadata");
      res.setHeader("Cache-Control", "private, no-store");
      res.json(getWorkerExportSets(exportComponents(), types));
    } catch {
      res.status(500).json({ message: "Could not load export sets. Please retry." });
    }
  });
  const handler: RequestHandler = async (req, res) => {
      let streamingStarted = false;
      let clientDisconnected = false;
      const exportStartedAt = Date.now();
      let firstByteAt: number | undefined;
      let totalBytes = 0;
      const onClientClose = () => {
        // `close` also follows a normal `end`; writableEnded distinguishes
        // that case from a client that went away while the export was running.
        if (!res.writableEnded) clientDisconnected = true;
      };
      res.once("close", onClientClose);

      const writeChunk = async (chunk: string): Promise<boolean> => {
        if (clientDisconnected || res.destroyed || res.writableEnded) {
          return false;
        }

        const bytes = Buffer.byteLength(chunk);
        const accepted = res.write(chunk);
        totalBytes += bytes;
        firstByteAt ??= Date.now();
        if (accepted) return true;

        let cancelWait = () => {};
        return await withExportTimeout(new Promise<boolean>((resolve, reject) => {
          let settled = false;
          const cleanup = () => {
            res.removeListener("drain", onDrain);
            res.removeListener("close", onClose);
            res.removeListener("error", onError);
          };
          const finish = (value: boolean, error?: Error) => {
            if (settled) return;
            settled = true;
            cleanup();
            if (error) reject(error);
            else resolve(value);
          };
          const onDrain = () =>
            finish(!clientDisconnected && !res.destroyed);
          const onClose = () => {
            clientDisconnected = true;
            finish(false);
          };
          const onError = (error: Error) => finish(false, error);
          cancelWait = () => finish(false);

          res.once("drain", onDrain);
          res.once("close", onClose);
          res.once("error", onError);
          if (clientDisconnected || res.destroyed) finish(false);
        }), "response backpressure", cancelWait);
      };

      try {
        if (req.method === "GET" && ("ssn" in req.query || "ssnFilter" in req.query)) {
          return res.status(400).json({ message: "SSN filters require a secure request body" });
        }
        const query = req.method === "POST" ? req.body ?? {} : req.query;
        const filters = parseWorkersWithDetailsFilters(query);
        const ssnFilter = req.method === "POST" ? parseWorkerSsnFilter(query.ssn) : undefined;
        // Resolve selection before any value lookup. SSN searches suppress ALL
        // sensitive identifiers, even when explicitly selected.
        const components = exportComponents();
        const groups: WorkerExportGroup[] = resolveWorkerExportGroups(query.groups, getWorkerExportSets(components, []), query.includeBenefits);
        const includeSensitive = groups.includes("sensitive") && !ssnFilter;
        const includeBenefits = groups.includes("benefits");
        const roleFilters = normalizeWorkerFilterExtensions(query);
        const exportPlan = getWorkerExportPlan(query);

        // These labels define the CSV shape and are read once. Per-worker
        // enrichment is intentionally done below for only the current batch.
        const [exportIdTypes, memberStatusOptions] = await withExportTimeout(
          Promise.all([
            (dependencies.workerIds.getExportIdTypes ? dependencies.workerIds.getExportIdTypes(includeSensitive) : (dependencies.workerIds as any).getShowOnListsIdTypes()) as Promise<ShowOnListsIdType[]>,
            groups.includes("membership") ? dependencies.getMemberStatusOptions() : Promise.resolve([]),
          ]),
          "export metadata",
        );
        const memberStatusNameMap = new Map<string, string>(
          memberStatusOptions.map((option) => [option.id, option.name]),
        );
        const showOnListsTypes = exportIdTypes.filter(type => includeSensitive || !isSystemWorkerIdType(type.id));
        const includeCardchecks = groups.includes("membership") && components.includes("cardcheck");
        const baseColumns = getWorkerExportSets(components, showOnListsTypes)
          .filter(set => groups.includes(set.id) && (set.id !== "sensitive" || includeSensitive))
          .flatMap(set => set.columns);
        const baseHeaders = new Set(baseColumns.map(c => typeof c === 'string' ? c : (c as any).header ?? String(c)));
        const extraColumns = exportPlan.columns.filter(c => !baseHeaders.has(c.header));
        const columns = [...baseColumns, ...extraColumns.map(c => c.header)];
        if (clientDisconnected || res.destroyed) return;

        const filename = `workers_export_${new Date()
          .toISOString()
          .split("T")[0]}.csv`;
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader(
          "Content-Disposition",
          buildContentDisposition("attachment", filename),
        );
        // Flush headers and the CSV header before the first worker query. This
        // lets proxies see progress while the remaining batches are read.
        res.flushHeaders();
        streamingStarted = true;
        if (!(await writeChunk(stringify([], { header: true, columns })))) {
          return;
        }

        let cursor: WorkerExportCursor | null = null;
        let totalRows = 0;
        let batchNumber = 0;
        while (!clientDisconnected && !res.destroyed) {
          const batchStartedAt = Date.now();
          const readStartedAt = Date.now();
          const batch: WorkerExportBatch = await withExportTimeout(
            dependencies.workers.getWorkersForExportBatch(
            {
              ...exportPlan.workerQuery,
              ssnFilter,
              ...filters,
              includeBenefits,
              exportGroups: groups,
              includeSensitive,
              ...roleFilters,
            },
            cursor,
            EXPORT_BATCH_SIZE,
            ),
            "batch read",
          );
          const readMs = Date.now() - readStartedAt;
          const workers: WorkerWithDetails[] = batch.rows;

          if (clientDisconnected || res.destroyed) return;
          if (workers.length === 0) {
            cursor = batch.nextCursor;
            break;
          }

          const workerIdsList = workers.map((worker) => worker.id);
          const employerIds: string[] = [
            ...new Set(
              workers.flatMap(
                (worker: WorkerWithDetails) =>
                  ((worker as any).denorm_employer_ids as string[] | null) ||
                  [],
              ),
            ) as Set<string>,
          ];
          const enrichmentStartedAt = Date.now();
          const [workerIdRecords, employerRecords, signedDates, emailOptins, smsOptins] = await withExportTimeout(
            Promise.all([
              (dependencies.workerIds.getWorkerIdsForExport ? dependencies.workerIds.getWorkerIdsForExport(workerIdsList, showOnListsTypes, includeSensitive) : (dependencies.workerIds as any).getWorkerIdsForListByWorkerIds(workerIdsList)),
              groups.includes("employment") ? dependencies.employers.getByIds(employerIds) : Promise.resolve([]),
              includeCardchecks && dependencies.cardchecks
                ? dependencies.cardchecks.getLatestSignedDatesByWorkerIds(workerIdsList)
                : Promise.resolve([]),
              groups.includes("contact") && dependencies.emailOptins ? dependencies.emailOptins.getEmailOptinsByEmails(
                workers.flatMap(worker => worker.contact_email ? [worker.contact_email] : []),
              ) : Promise.resolve(new Map<string, { optin: boolean }>()),
              groups.includes("contact") && dependencies.smsOptins ? dependencies.smsOptins.getSmsOptinsByPhoneNumbers(
                workers.flatMap(worker => worker.phone_number ? [worker.phone_number] : []),
              ) : Promise.resolve(new Map<string, { optin: boolean }>()),
            ]),
            "batch enrichment",
          );
          const enrichmentMs = Date.now() - enrichmentStartedAt;

          const workerIdMap = new Map<string, Map<string, string>>();
          for (const workerIdRecord of workerIdRecords) {
            if (!workerIdMap.has(workerIdRecord.workerId)) {
              workerIdMap.set(workerIdRecord.workerId, new Map());
            }
            workerIdMap
              .get(workerIdRecord.workerId)!
              .set(workerIdRecord.typeId, [
                workerIdMap.get(workerIdRecord.workerId)!.get(workerIdRecord.typeId),
                workerIdRecord.value,
              ].filter(Boolean).join("; "));
          }
          const employerNameMap = new Map(
            employerRecords.map((employer: { id: string; name: string }) => [employer.id, employer.name] as [string, string]),
          );
          const cardcheckDates = includeCardchecks
            ? new Map<string, string>(signedDates.map((record: { workerId: string; signedDate: string | null }) => [record.workerId, record.signedDate ?? ""]))
            : null;
          const csvRows = workers.map((worker: WorkerWithDetails) => {
            const publicWorker = toPublicWorkerListRow(worker);
            const row = workerToCsvRow(
              includeSensitive ? { ...toPublicWorkerListRow(worker), ssn: worker.ssn } : toPublicWorkerListRow(worker),
              showOnListsTypes,
              workerIdMap,
              employerNameMap,
              memberStatusNameMap,
              includeBenefits,
              includeSensitive,
              cardcheckDates,
              emailOptins,
              smsOptins,
            );

            for (const col of extraColumns) (row as Record<string, string>)[col.header] = col.format(publicWorker);
            return row;
          });

          const csvChunk = stringify(csvRows, { header: false, columns });
          const writeStartedAt = Date.now();
          if (!(await writeChunk(csvChunk))) {
            return;
          }
          const writeMs = Date.now() - writeStartedAt;
          totalRows += workers.length;
          batchNumber += 1;
          cursor = batch.nextCursor;
          console.info("worker export batch", {
            batch: batchNumber,
            rows: workers.length,
            readMs,
            enrichmentMs,
            writeMs,
            durationMs: Date.now() - batchStartedAt,
            bytes: Buffer.byteLength(csvChunk),
          });
          if (!cursor) break;
        }

        if (!clientDisconnected && !res.destroyed) {
          const finished = new Promise<boolean>(resolve => {
            const onFinish = () => { cleanup(); resolve(true); };
            const onClose = () => { cleanup(); resolve(false); };
            const cleanup = () => {
              res.removeListener("finish", onFinish);
              res.removeListener("close", onClose);
            };
            res.once("finish", onFinish);
            res.once("close", onClose);
          });
          res.end();
          if (await withExportTimeout(finished, "response completion")) {
            console.info("worker export complete", {
              batches: batchNumber,
              rows: totalRows,
              bytes: totalBytes,
              firstByteMs: firstByteAt === undefined ? null : firstByteAt - exportStartedAt,
              durationMs: Date.now() - exportStartedAt,
            });
          }
        }
      } catch (error) {
        if (!streamingStarted && (error instanceof WorkerExportGroupError || error instanceof WorkerSsnFilterError || error instanceof WorkerDirectoryFilterError)) {
          return res.status(400).json({ message: error.message });
        }
        // SQL errors may carry prepared-statement parameters, including a
        // body-only SSN search. Never put the thrown object in export logs.
        console.error("Failed to export workers:", {
          method: req.method, stage: streamingStarted ? "stream" : "setup",
          type: error instanceof Error ? error.name : "unknown",
          durationMs: Date.now() - exportStartedAt,
        });
        if (streamingStarted || res.headersSent) {
          // Once CSV bytes have been sent, a JSON error would corrupt the
          // download and Express cannot safely send a second response.
          if (!res.destroyed && typeof res.destroy === "function") res.destroy();
        } else if (!res.headersSent) {
          res.status(500).json({ message: "Failed to export workers" });
        }
      } finally {
        res.removeListener("close", onClientClose);
      }
    };
  app.get("/api/workers/export", requireAuth, requirePermission("staff"), handler);
  app.post("/api/workers/export", requireAuth, requirePermission("staff"), requirePermission("workers.ssn"), handler);
}