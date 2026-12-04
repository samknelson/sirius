import { alterHooks } from "../../../shared/alter";
import { myShopsUploadTypes } from "../../../server/plugins/dashboard/plugins/my-shops";

alterHooks.registerSync(myShopsUploadTypes, {
  id: "sitespecific.gbhet.legal.my-shops",
  description: "Show the latest legal upload for each employer",
  component: "sitespecific.gbhet.legal",
  priority: 0,
  metadata: {},
  alter: types => [...types, "gbhet_legal_workers_monthly", "gbhet_legal_workers_corrections"],
});
