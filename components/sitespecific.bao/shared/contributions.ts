import type { ComponentContributions } from "../../../shared/component-contributions";

declare module "@shared/tabRegistry" {
  interface TabEntityTypes {
    bao_cobra_case: true;
    bao_case: true;
  }
}

export const contributions: ComponentContributions = {
  menu: [
    { parent: "workers", before: "worker-comms-compliance", node: {
      id: "bao-exemptions", label: "BAO Exemptions", icon: "Upload", href: "/workers/bao-exemptions",
      active: { type: "includes", value: "/bao-exemptions" }, testId: "menu-bao-exemptions",
      gate: { allOf: [{ policy: "staff" }, { component: "sitespecific.bao" }, { component: "trust.benefits.eligibility.exemptions" }] },
    } },
    { parent: "workers", before: "worker-comms-compliance", node: {
      id: "bao-care-incentives", label: "BAO Care Incentives", icon: "Upload", href: "/workers/bao-care-incentives",
      active: { type: "includes", value: "/bao-care-incentives" }, testId: "menu-bao-care-incentives",
      gate: { allOf: [{ policy: "staff" }, { component: "sitespecific.bao" }] },
    } },
    { parent: "workers", before: "cardcheck-definitions", node: {
      id: "bao-cobra-cases", label: "COBRA", icon: "Shield", href: "/cobra/cases",
      active: { type: "prefix", value: "/cobra" }, testId: "nav-bao-cobra-top",
      gate: { allOf: [{ component: "sitespecific.bao" }, { policy: "staff" }] },
    } },
    { before: "users", node: {
      id: "bao-cases", label: "Cases", icon: "Briefcase", href: "/bao/cases",
      active: { type: "prefix", value: "/bao/cases" }, testId: "nav-bao-cases",
      gate: { allOf: [{ component: "sitespecific.bao" }, { policy: "staff" }] },
    } },
  ],
  tabs: [
    { entity: "worker", parent: "benefits", before: "benefits-current", tab: { id: "benefits-summary", label: "Summary", hrefTemplate: "/workers/{id}/benefits/summary", policyId: "worker.mine", component: "sitespecific.bao" } },
    { entity: "worker", before: "accounting", tab: { id: "sitespecific-bao-beneficiaries", label: "Beneficiaries", hrefTemplate: "/workers/{id}/sitespecific/bao/beneficiaries", policyId: "worker.view", component: "sitespecific.bao" } },
    { entity: "worker", before: "accounting", tab: { id: "sitespecific-bao-cobra", label: "COBRA", hrefTemplate: "/workers/{id}/sitespecific/bao/cobra", policyId: "worker.cobra", component: "sitespecific.bao" } },
    { entity: "worker", before: "accounting", tab: { id: "sitespecific-bao-dp", label: "Domestic Partner", hrefTemplate: "/workers/{id}/sitespecific/bao/dp", policyId: "worker.dp", component: "sitespecific.bao" } },
    { entity: "worker", before: "accounting", tab: { id: "sitespecific-bao-dc", label: "Disability Credit", hrefTemplate: "/workers/{id}/sitespecific/bao/disability-credit", policyId: "worker.dc", component: "sitespecific.bao" } },
    { entity: "worker", parent: "accounting", tab: { id: "sitespecific-bao-echp", label: "Event Center Hours Purchase", hrefTemplate: "/workers/{id}/ledger/sitespecific/bao/echp", policyId: "worker.mine", component: "sitespecific.bao" } },
    { entity: "worker", before: "logs", tab: { id: "cases", label: "Cases", hrefTemplate: "/workers/{id}/cases", permission: "staff", component: "sitespecific.bao" } },
    { entity: "employer", before: "logs", tab: { id: "cases", label: "Cases", hrefTemplate: "/employers/{id}/cases", permission: "staff", component: "sitespecific.bao" } },
    { entity: "employer", tab: { id: "sitespecific-bao-immediate-eligibility", label: "Immediate Eligibility", hrefTemplate: "/employers/{id}/sitespecific-bao-immediate-eligibility", permission: "staff", component: "sitespecific.bao" } },
    { entity: "provider", before: "notes", tab: { id: "premium-files", label: "Premium Files", hrefTemplate: "/trust/provider/{id}/premium-files", permission: "staff", component: "sitespecific.bao" } },
    { entity: "provider", before: "logs", tab: { id: "cases", label: "Cases", hrefTemplate: "/trust/provider/{id}/cases", permission: "staff", component: "sitespecific.bao" } },
    { entity: "bao_cobra_case", tab: { id: "details", label: "Details", hrefTemplate: "/cobra/cases/{id}", permission: "staff", component: "sitespecific.bao" } },
    { entity: "bao_cobra_case", tab: { id: "edit", label: "Edit", hrefTemplate: "/cobra/cases/{id}/edit", permission: "staff", component: "sitespecific.bao" } },
    { entity: "bao_case", tab: { id: "details", label: "Details", hrefTemplate: "/bao/cases/{id}", permission: "staff", component: "sitespecific.bao" } },
  ],
};
