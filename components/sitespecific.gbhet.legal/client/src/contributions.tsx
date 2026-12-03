import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";
import { RunView as View0 } from "./plugins/wizards/report_gbhet_legal_compliance/RunView";
import { ResultsTable as View1 } from "./plugins/wizards/report_gbhet_legal_compliance/ResultsTable";
import { RunView as View2 } from "./plugins/wizards/gbhet_legal_workers_monthly/RunView";
import { Preview as View3 } from "./plugins/wizards/gbhet_legal_workers_monthly/Preview";
import { Confirmation as View4 } from "./plugins/wizards/gbhet_legal_workers_monthly/Confirmation";
import { GbhetValidate as View5 } from "./plugins/wizards/gbhet_legal_workers_monthly/GbhetValidate";
import { GbhetBenefits as View6 } from "./plugins/wizards/gbhet_legal_workers_monthly/GbhetBenefits";
import { FeedUpload as View7 } from "./plugins/wizards/gbhet_legal_workers_monthly/FeedUpload";
import { FeedResults as View8 } from "./plugins/wizards/gbhet_legal_workers_monthly/FeedResults";
import { FeedMap as View9 } from "./plugins/wizards/gbhet_legal_workers_monthly/FeedMap";
import { RunView as View10 } from "./plugins/wizards/gbhet_legal_workers_corrections/RunView";
import { Preview as View11 } from "./plugins/wizards/gbhet_legal_workers_corrections/Preview";
import { Confirmation as View12 } from "./plugins/wizards/gbhet_legal_workers_corrections/Confirmation";
import { GbhetValidate as View13 } from "./plugins/wizards/gbhet_legal_workers_corrections/GbhetValidate";
import { GbhetBenefits as View14 } from "./plugins/wizards/gbhet_legal_workers_corrections/GbhetBenefits";
import { FeedUpload as View15 } from "./plugins/wizards/gbhet_legal_workers_corrections/FeedUpload";
import { FeedResults as View16 } from "./plugins/wizards/gbhet_legal_workers_corrections/FeedResults";
import { FeedMap as View17 } from "./plugins/wizards/gbhet_legal_workers_corrections/FeedMap";
import { CancellationTrigger, CancellationPanel } from "./Cancellation";
import InitialWorkerImport from "./InitialWorkerImport";
import EligibilityDescription from "./EligibilityDescription";

export const contributions: ComponentBrowserContributions = { pluginViews: {wizardSteps: {
"report_gbhet_legal_compliance:RunView": View0,
"report_gbhet_legal_compliance:ResultsTable": View1,
"gbhet_legal_workers_monthly:RunView": View2,
"gbhet_legal_workers_monthly:Preview": View3,
"gbhet_legal_workers_monthly:Confirmation": View4,
"gbhet_legal_workers_monthly:GbhetValidate": View5,
"gbhet_legal_workers_monthly:GbhetBenefits": View6,
"gbhet_legal_workers_monthly:FeedUpload": View7,
"gbhet_legal_workers_monthly:FeedResults": View8,
"gbhet_legal_workers_monthly:FeedMap": View9,
"gbhet_legal_workers_corrections:RunView": View10,
"gbhet_legal_workers_corrections:Preview": View11,
"gbhet_legal_workers_corrections:Confirmation": View12,
"gbhet_legal_workers_corrections:GbhetValidate": View13,
"gbhet_legal_workers_corrections:GbhetBenefits": View14,
"gbhet_legal_workers_corrections:FeedUpload": View15,
"gbhet_legal_workers_corrections:FeedResults": View16,
"gbhet_legal_workers_corrections:FeedMap": View17
}}, slots: [{slot:"wizard.tab-triggers",component:"sitespecific.gbhet.legal",section:CancellationTrigger},{slot:"wizard.panels",component:"sitespecific.gbhet.legal",section:CancellationPanel},{slot:"employer-onboarding.worker-import",component:"sitespecific.gbhet.legal",section:InitialWorkerImport},{slot:"benefit-eligibility.rule-description",component:"sitespecific.gbhet.legal",section:EligibilityDescription}] };
