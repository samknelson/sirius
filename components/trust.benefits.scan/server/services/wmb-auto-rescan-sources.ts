import { alterHooks } from "@shared/alter";

export interface WmbAutoRescanSources {
  perWorker: string[];
  bulk: string[];
}

const coreSources: WmbAutoRescanSources = {
  perWorker: [
    "worker_update", "work_status_saved", "wmb_saved", "cardcheck_saved",
    "ledger_entry_saved", "employment_saved",
  ],
  bulk: ["auto_hours_bulk"],
};

export const wmbAutoRescanSourcesHook = alterHooks.declareSync<WmbAutoRescanSources, Record<string, never>>({
  id: "wmb.auto-rescan.sources",
  description: "Extend automatic benefits-rescan queue sources",
  semantics: "Metadata only. Add owned persisted source IDs to the rate-capped per-worker or bulk group; never add manual-run sources. Core sources are always retained. Disabled components contribute nothing.",
});

/** Resolve at use time so component availability changes affect the next claim. */
export function getWmbAutoRescanSources(): WmbAutoRescanSources {
  const sources = alterHooks.runSync(wmbAutoRescanSourcesHook, {
    perWorker: [...coreSources.perWorker], bulk: [...coreSources.bulk],
  }, {});
  return {
    perWorker: [...new Set([...coreSources.perWorker, ...sources.perWorker])],
    bulk: [...new Set([...coreSources.bulk, ...sources.bulk])],
  };
}
