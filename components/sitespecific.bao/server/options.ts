import { registerOptionsContribution } from "../../../server/modules/options-contributions";
import type { OptionsTypeName } from "../../../server/storage/unified-options";
import { validateWorkerMsDataThreshold } from "../shared/worker-ms-threshold";
import { baoOptionsDefinitions } from "./options-definitions";
import { guardBaoOptionDelete, validateBaoCaseStatusWrite, validateBaoStatusImport } from "./options-rules";
import { beforeCaseStatusWrite } from "./storage/option-status-write";

for (const [name, definition] of Object.entries(baoOptionsDefinitions)) {
  const type = name as OptionsTypeName;
  registerOptionsContribution({
    id: `sitespecific.bao.options.${type}`, component: "sitespecific.bao", type,
    definition: type === "bao-case-status" ? { ...definition, beforeWrite: beforeCaseStatusWrite } : definition,
    validate: type === "bao-case-status"
      ? (_data, context) => context ? validateBaoCaseStatusWrite(context.values, context.id, context.current) : null
      : undefined,
    validateResolvedImport: type === "bao-case-status" ? validateBaoStatusImport : undefined,
    deleteGuard: id => guardBaoOptionDelete(type, id),
  });
}
registerOptionsContribution({
  id: "sitespecific.bao.worker-ms-threshold", component: "sitespecific.bao", type: "worker-ms",
  fields: [{
    name: "baoThreshold", label: "Hours Threshold", inputType: "number", min: 0,
    required: false, placeholder: "Default when blank",
    helperText: "Qualifying hours required each examined month for BAO eligibility under this status. Leave blank to use the plugin default.",
    showInTable: true, columnHeader: "Hours Threshold", dataPath: ["sitespecific", "bao", "threshold"],
    requiredComponent: "sitespecific.bao",
  }],
  validate: data => validateWorkerMsDataThreshold(data) ?? null,
});
