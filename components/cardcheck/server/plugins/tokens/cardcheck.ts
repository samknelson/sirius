import { registerTokenPlugin } from "../../../../../server/plugins/tokens/registry";
import { memo, tokenEntityOf } from "../../../../../server/plugins/tokens/types";
import { CARDCHECK_TOKEN_FIELDS, cardcheckTokenRow } from "../../../shared/cardcheck-notification";

registerTokenPlugin({
  metadata: {
    id: "token.worker.cardcheck", name: "Cardcheck",
    description: "The worker's most recent cardcheck", segmentName: "cardcheck",
    inputTypes: ["worker"], outputType: "cardcheck", requiredComponent: "cardcheck",
    entityFields: CARDCHECK_TOKEN_FIELDS,
    sampleSets: [
      { id: "martian", label: "Martian", values: { type: "Authorization", status: "Signed", signed_date: "March 14, 2031" } },
      { id: "historical", label: "Historical", values: { type: "Authorization", status: "Signed", signed_date: "December 10, 1843" } },
      { id: "mythological", label: "Mythological", values: { type: "Authorization", status: "Not signed", signed_date: "—" } },
    ],
    previewEntity: {
      gate: { scope: "record", policy: "cardcheck.view" },
      async load(storage, id) {
        const cardcheck = await storage.cardchecks.getCardcheckById(id);
        if (!cardcheck) return null;
        const definition = await storage.cardcheckDefinitions.getCardcheckDefinitionById(cardcheck.cardcheckDefinitionId);
        const row = cardcheckTokenRow({ ...cardcheck, type: definition?.name ?? "Unknown" });
        return { entity: { kind: "cardcheck", row }, label: `${row.type} — ${row.status}` };
      },
    },
    entityLocation: { tabEntity: "worker", idField: "worker_id", defaultTab: "cardchecks" },
  },
  async resolve(entity, _args, ctx) {
    const workerId = tokenEntityOf(entity, "worker")?.row.id;
    if (typeof workerId !== "string") return null;
    const cc = await memo(ctx, `cardcheck:${workerId}`,
      async () => (await ctx.storage.cardcheckTokens.getLatestCardcheckForWorker(workerId)) ?? null);
    return cc ? { kind: "cardcheck", row: cardcheckTokenRow(cc) } : null;
  },
});
