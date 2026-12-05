import { workerTrustElections } from "../shared/schema/trust/elections-schema";

export const metadataContexts = {
  worker_trust_elections: {
    table: workerTrustElections, label: "Trust Elections",
    hrefTemplate: "/trust/election/{id}", component: "trust.elections",
    recordGo: { kind: "policy", id: "staff", componentId: "trust.elections" },
  },
} as const;
