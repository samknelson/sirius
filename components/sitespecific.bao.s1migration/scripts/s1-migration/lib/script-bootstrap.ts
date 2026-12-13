/**
 * Shared lightweight bootstrap for every storage-touching S1 migration script.
 *
 * Import this module FIRST in every `load-*`, `seed-*`, `repair-*`,
 * `verify-*`, `report-*`, `sync.ts`, and storage-touching `stage.ts` entry
 * point so standalone scripts boot the storage, component-gate, snapshot, and
 * storage-path alter-hook registries without loading all 46 component startups
 * and `component-server-modules` (which add ~200+ MB RSS per process and
 * caused OOM kills in 2048 MB Fargate tasks).
 *
 * Non-fleet scripts that enumerate all component plugins (such as
 * `lockout-bootstrap-crons.ts`) explicitly import `component-startups`
 * themselves.
 *
 * Ordering invariants:
 *   1. Import the aggregate storage (`server/storage/database`) before any
 *      component-internal storage module so component `createStorage()` calls
 *      never run mid-evaluation of a leaf storage file.
 *   2. Register the storage-path alter hooks that S1 migration storage calls
 *      invoke and wire component gates.
 *   3. Close snapshot capture/entity registration, close `alterHooks` with the
 *      real component capability checks, and register the alter catalog.
 *   4. Load the component cache (unless running an import-only `--help` check
 *      or under a partial unit-test storage mock) so synchronous component
 *      gates (`isComponentEnabledSync`, `optionalComponentStorage`, sync alter
 *      hooks, entity-metadata gates) work immediately on the first storage call.
 *   5. Log process RSS to stderr so bootstrap memory cost is visible in logs
 *      without polluting stdout JSON envelopes.
 */
import { storage } from "../../../../../server/storage/database";
import { alterHooks } from "@shared/alter";
import { registerAlterCatalog } from "@shared/alter/catalog";
import { setCatalogComponentSource } from "@shared/catalog";
import { getComponentById } from "@shared/components";
import {
  getComponentCacheRevision,
  isCacheInitialized,
  isComponentEnabledSync,
  loadComponentCache,
} from "../../../../../server/services/component/cache";
import { setMetadataComponentGate } from "../../../../../server/storage/entity-metadata-component-gate";
import { closeSnapshotCaptureRegistration } from "../../../../../server/services/snapshots/capture";
import { closeSnapshotEntityRegistration } from "../../../../../server/modules/snapshots";

// Storage-path alter hook registrations only (leaf modules — no Express routes,
// help entries, wizards, dashboards, event notifiers, or cron plugins).
import { registerHostBenefitEffects } from "../../../../trust.benefits/server/storage/host-effects";
import { registerRelationBenefitEffects } from "../../../../trust.benefits/server/relation-effects";
import { registerElectionBenefitFacts } from "../../../../trust.benefits/server/election-benefit-facts";
import { registerPolicyCloneEffects } from "../../../../trust.benefits/server/policy-clone-effects";
import { registerWorkerDirectoryRelations } from "../../../../worker.relations/server/directory-relations";
import { registerPayments } from "../../../../sitespecific.bao/server/payments";
import { registerCoverageSourceClassification } from "../../../../sitespecific.bao/server/coverage-source-classification";
import { registerExemptionSources } from "../../../../sitespecific.bao/server/exemption-source";
import { entityNotesDeleteRefusalHook } from "../../../../../server/services/entity-notes/extensions";
import { getNoteDeleteRefusal } from "../../../../sitespecific.bao/server/storage/note-delete-refusal";
import { workerEvidenceChangedHook } from "../../../../../server/storage/workers/evidence-changed";
import {
  coverageDecisionEvidenceHook,
  coverageTerminationReplayHook,
} from "../../../../trust.benefits/server/services/coverage-spans/decision-evidence";
import { readCoverageDecisionEvidence } from "../../../../trust.benefits.scan/server/storage/coverage-decision-evidence";
import { readTerminationReplay } from "../../../../trust.benefits.scan/server/storage/termination-replay";
import { exemptionSourceReadHook } from "../../../../trust.benefits.eligibility.exemptions/shared/trust-exemption-source";
import {
  s1ExemptionSourceSchema,
  TRUST_EXEMPTION_SOURCE_S1_APPEAL_ELECTION,
} from "../../../shared/exemption-source";

export function isImportOnlyCheck(argv: readonly string[] = process.argv): boolean {
  return argv.includes("--help") || argv.includes("-h") || argv.includes("--check-import");
}

function registerStoragePathAlterHooks(): void {
  registerHostBenefitEffects();
  registerRelationBenefitEffects();
  registerElectionBenefitFacts();
  registerPolicyCloneEffects();
  registerWorkerDirectoryRelations();
  registerPayments();
  registerCoverageSourceClassification();
  registerExemptionSources();

  alterHooks.register(entityNotesDeleteRefusalHook, {
    id: "sitespecific.bao.notes.retention",
    component: "sitespecific.bao",
    priority: 10,
    metadata: {},
    description: "Protect case-linked notes while BAO is enabled",
    async alter(refusal, { note }) {
      return refusal ?? (await getNoteDeleteRefusal([note.id]));
    },
  });

  const scanComponent = "trust.benefits.scan";
  alterHooks.register(coverageTerminationReplayHook, {
    id: `${scanComponent}.termination-replay`,
    component: scanComponent,
    priority: 10,
    metadata: {},
    description: "Replay original per-person scan decisions for maintained benefit endings",
    alter: (_evidence, { workerId }) => readTerminationReplay(workerId),
  });
  alterHooks.register(coverageDecisionEvidenceHook, {
    id: `${scanComponent}.decision-evidence`,
    component: scanComponent,
    priority: 10,
    metadata: {},
    description: "Supply bounded scan evidence without coupling Benefits or EDI to Scan's tables",
    async alter(evidence, context) {
      return [...evidence, ...(await readCoverageDecisionEvidence(context))];
    },
  });
  alterHooks.register(workerEvidenceChangedHook, {
    id: `${scanComponent}.worker-evidence`,
    component: scanComponent,
    priority: 10,
    metadata: {},
    description: "Invalidate queued benefit decisions on the evidence writer's connection",
    async alter(notified, { workerId }) {
      await storage.wmbScanQueue.invalidateWorkerScans(workerId);
      return notified + 1;
    },
  });

  alterHooks.registerSync(exemptionSourceReadHook, {
    id: "sitespecific.bao.s1migration.exemption-source",
    component: "sitespecific.bao.s1migration",
    priority: 10,
    metadata: {},
    description: "Project validated S1 appeal-election exemption provenance",
    alter(value, { rawSource }) {
      const kind =
        rawSource && typeof rawSource === "object"
          ? (rawSource as { kind?: unknown }).kind
          : undefined;
      if (kind !== TRUST_EXEMPTION_SOURCE_S1_APPEAL_ELECTION) return value;
      return {
        source: s1ExemptionSourceSchema.parse(rawSource),
        sourceLabel: "S1 Appeal Election",
      };
    },
  });
}

if (!alterHooks.isClosed()) {
  registerStoragePathAlterHooks();
  setCatalogComponentSource({
    isEnabled: isComponentEnabledSync,
    getRevision: getComponentCacheRevision,
  });
  setMetadataComponentGate(isComponentEnabledSync);
  closeSnapshotCaptureRegistration();
  closeSnapshotEntityRegistration();
  alterHooks.close({
    isKnown: (id) => getComponentById(id) !== undefined,
    isEnabled: async (id) => {
      await loadComponentCache();
      return isComponentEnabledSync(id);
    },
    isEnabledSync: isComponentEnabledSync,
  });
  registerAlterCatalog();
}

if (
  !isImportOnlyCheck() &&
  !isCacheInitialized() &&
  typeof storage?.variables?.getByName === "function"
) {
  await loadComponentCache();
}

{
  const mem = process.memoryUsage();
  const maxRssKb = process.resourceUsage().maxRSS;
  const rssMb = Math.round((mem.rss / 1024 / 1024) * 10) / 10;
  const peakRssMb = Math.round((maxRssKb / 1024) * 10) / 10;
  const heapUsedMb = Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10;
  console.error(
    `[script-bootstrap] ready rss=${rssMb}MB peakRss=${peakRssMb}MB heapUsed=${heapUsedMb}MB`,
  );
}
