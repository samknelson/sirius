import { registerFloodPlugin } from "../registry";
import { CHECKOUT_FLOOD_EVENT } from "../../../../flood/constants";

registerFloodPlugin({
  id: CHECKOUT_FLOOD_EVENT, name: "Online checkout sessions", singleton: true,
  description: "Limits online checkout session creation per payer and account.",
  defaults: { threshold: 5, windowSeconds: 600 },
  getIdentifier(context) {
    if (!context.userId || !context.eaId) throw new Error("userId and eaId are required for ledger checkout");
    return `${context.userId}|${context.eaId}`;
  },
  resolveIdentifierName: async identifier => identifier.split("|")[0] || null,
});
