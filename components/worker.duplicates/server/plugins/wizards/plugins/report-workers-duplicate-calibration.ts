import { registerWizardPlugin } from "../../../../../../server/plugins/wizards/registry";
import type { WizardPlugin } from "../../../../../../server/plugins/wizards/types";
import { ReportWorkersDuplicateCalibration } from "../engine/types/report_workers_duplicate_calibration";
import {
  buildGenericInputsStep,
  buildReportRunStep,
  buildReportResultsStep,
} from "../../../../../../server/plugins/wizards/plugins/report-steps";

const report = new ReportWorkersDuplicateCalibration();

export const reportWorkersDuplicateCalibrationPlugin: WizardPlugin = {
  id: "report_workers_duplicate_calibration",
  name: "Possible Duplicate Workers Calibration",
  description:
    "Counts of open possible-duplicate pairs by level and a sample of 50 Strong and 50 Medium pairs (names and SSN last 4 only) for threshold review",
  requiredPolicy: "admin",
  category: "Workers",
  isReport: true,
  needsReadOnlyDb: true,
  steps: [
    buildGenericInputsStep(
      "This report reads the pairs found by the latest nightly Possible Duplicate Workers scan. Continue to run it.",
    ),
    buildReportRunStep(report, () => ({})),
    buildReportResultsStep(),
  ],
};

registerWizardPlugin(reportWorkersDuplicateCalibrationPlugin);
