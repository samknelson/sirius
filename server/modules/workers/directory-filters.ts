import { normalizeWorkerDirectoryFilters } from "@shared/worker-directory-filters";
import { normalizeWorkerBenefitRoleFilters } from "../../../components/trust.benefits/shared/worker-benefit-role-filters";
import { isCacheInitialized, isComponentEnabledSync } from "../../services/component/cache";
import type { WorkersExportParams } from "../../storage/workers";

/** One parser for list, all-matching selection and streaming exports. */
export function parseWorkersWithDetailsFilters(query: Record<string, unknown>): WorkersExportParams {
  const scalar = (key: string) => typeof query[key] === "string" && query[key] !== "all" ? query[key] as string : undefined;
  const validStatuses = ["all", "has_email", "missing_email", "has_phone", "missing_phone", "has_address", "missing_address", "complete", "incomplete"];
  return {
    nameIdSearch: typeof query.nameIdSearch === "string" ? query.nameIdSearch : undefined,
    contactSearch: typeof query.contactSearch === "string" ? query.contactSearch : undefined,
    sortBy: query.sortBy === "firstName" || query.sortBy === "employer" ? query.sortBy : "lastName",
    sortOrder: query.sortOrder === "desc" ? "desc" : "asc",
    employerId: scalar("employerId"),
    employerTypeId: scalar("employerTypeId"),
    bargainingUnitId: scalar("bargainingUnitId"),
    benefitId: scalar("benefitId"),
    contactStatus: validStatuses.includes(String(query.contactStatus)) ? query.contactStatus as WorkersExportParams["contactStatus"] : "all",
    hasMultipleEmployers: query.hasMultipleEmployers === "true" || query.hasMultipleEmployers === true,
    jobTitle: typeof query.jobTitle === "string" && query.jobTitle.trim() ? query.jobTitle.trim() : undefined,
    memberStatusId: scalar("memberStatusId"),
    representativeId: scalar("representativeId"),
    ...normalizeWorkerDirectoryFilters(query),
    ...normalizeWorkerBenefitRoleFilters(query, isCacheInitialized() && isComponentEnabledSync("trust.benefits")),
  };
}
