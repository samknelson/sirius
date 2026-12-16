import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";
import { StripeAddPaymentMethod } from "./plugins/wc-vendors/stripe/StripeAddPaymentMethod";
import { StripePayComponent } from "./plugins/wc-vendors/stripe/StripePayComponent";

export const contributions: ComponentBrowserContributions = {
  pluginViews: {
    wcVendorAdd: {
      "stripe:StripeAddPaymentMethod": StripeAddPaymentMethod,
    },
    wcVendorPay: {
      "stripe:StripePayComponent": StripePayComponent,
    },
  },
};
