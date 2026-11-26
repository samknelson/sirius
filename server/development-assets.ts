import type { RequestHandler } from "express";

/**
 * Vite modules are public source assets, not application requests. Serve only
 * its reserved asset namespaces before sessions/Passport so a signed-in page
 * load doesn't renew and lock the same database session for every module.
 * Never use a file-extension rule here: an API can legitimately end in ".js".
 */
export function createDevelopmentAssetHandler() {
  let handler: RequestHandler | undefined;
  const middleware: RequestHandler = (req, res, next) => {
    const asset = req.path === "/@react-refresh" ||
      ["/@vite/", "/@id/", "/@fs/", "/src/", "/node_modules/"].some(prefix => req.path.startsWith(prefix));
    if (!handler || !asset || (req.method !== "GET" && req.method !== "HEAD")) return next();
    return handler(req, res, next);
  };
  return {
    middleware,
    attach(nextHandler: RequestHandler) { handler = nextHandler; },
  };
}

export const developmentAssets = createDevelopmentAssetHandler();
