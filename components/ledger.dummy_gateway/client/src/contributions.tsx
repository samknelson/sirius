import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";
import { DummyAddPaymentMethod } from "./plugins/wc-vendors/dummy/DummyAddPaymentMethod";
import { DummyPayComponent } from "./plugins/wc-vendors/dummy/DummyPayComponent";

export const contributions: ComponentBrowserContributions = {
  pluginViews: {
    wcVendorAdd: {
      "dummy:DummyAddPaymentMethod": DummyAddPaymentMethod,
    },
    wcVendorPay: {
      "dummy:DummyPayComponent": DummyPayComponent,
    },
  },
};
