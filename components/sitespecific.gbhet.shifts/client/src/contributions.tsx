import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";
import { RunView as View0 } from "./plugins/wizards/gbhe_local26_hourly/RunView";
import { Local26WeekDates as View1 } from "./plugins/wizards/gbhe_local26_hourly/Local26WeekDates";
import { Local26Validate as View2 } from "./plugins/wizards/gbhe_local26_hourly/Local26Validate";
import { Local26Results as View3 } from "./plugins/wizards/gbhe_local26_hourly/Local26Results";
import { Local26Map as View4 } from "./plugins/wizards/gbhe_local26_hourly/Local26Map";
import { FeedUpload as View5 } from "./plugins/wizards/gbhe_local26_hourly/FeedUpload";
export const contributions: ComponentBrowserContributions = { pluginViews: {wizardSteps: {
"gbhe_local26_hourly:RunView": View0,
"gbhe_local26_hourly:Local26WeekDates": View1,
"gbhe_local26_hourly:Local26Validate": View2,
"gbhe_local26_hourly:Local26Results": View3,
"gbhe_local26_hourly:Local26Map": View4,
"gbhe_local26_hourly:FeedUpload": View5
}} };
