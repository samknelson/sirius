/**
 * The one operation a webclient vendor must offer to be usable as a site's
 * monitoring connection. Each vendor returns its own shape of reply.
 */
export const MONITOR_POLL = "monitor.poll";

export const NO_ARGS = { type: "object" as const, properties: {}, additionalProperties: false };

declare module "../../../../../server/plugins/wc-vendors/types" {
  interface WcVendorOperations {
    "monitor.poll": { args: void; result: object };
  }
}
