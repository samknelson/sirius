import { requestContext, type RequestContext } from "../../../../server/middleware/request-context";

declare module "../../../../server/middleware/request-context" {
  interface RequestContext {
    /** Scan-originated coverage writes must not enqueue the same scan again. */
    wmbScanWrite?: boolean;
  }
}

export function isWmbScanWrite(): boolean {
  return requestContext.getStore()?.wmbScanWrite === true;
}

/** Keep the original request ALS so actor, after-commit and loop-guard semantics agree. */
export function withWmbScanWrites<T>(fn: () => Promise<T>): Promise<T> {
  const current = requestContext.getStore();
  const next: RequestContext = { ...(current ?? {}), wmbScanWrite: true };
  return requestContext.run(next, fn);
}
