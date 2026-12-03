import { registerEnvironmentVariable } from "../../../server/config/env-registry";

registerEnvironmentVariable({
  name: "ALLOW_BAO_DC_RECONCILIATION_SEED",
  description: "Development-only opt-in for the BAO Disability Credit reconciliation fixture seeder.",
  secret: false,
  category: "development",
  changeTakesEffect: "restart",
});
