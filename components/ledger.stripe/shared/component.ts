import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "ledger.stripe",
  name: "Stripe Integration",
  description: "Integration with the Stripe payment processing system",
  enabledByDefault: false,
  dependsOnComponents: ["ledger"],
  category: "ledger",
  // Seed a default wc-vendors config naming the secret that holds the
  // Stripe API credentials. Materialized on enable (and at boot for an
  // already-enabled component); admin edits to name/ordering/data are
  // preserved on re-enable.
  pluginConfigs: [
    {
      pluginKind: "wc-vendors",
      pluginId: "stripe",
      siriusId: "auto.ledger.stripe.default",
      name: "Stripe (Default)",
      data: {
        secretName: "STRIPE_DEFAULT",
        webhookSecretName: "STRIPE_WEBHOOK_SECRET",
      },
    },
  ],
};
