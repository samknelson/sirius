import type { RequestHandler, Request, Response } from "express";
import { alterHooks } from "@shared/alter";

export const webServiceObservationHook = alterHooks.declare<null, { request: Request; response: Response }>({
  id: "webservices.request.observe",
  description: "Install optional private web-service diagnostics",
  semantics: "Observation only; absent or failed observers must not change authentication, dispatch or the response.",
});

export const observeWebServiceRequest: RequestHandler = async (request, response, next) => {
  try {
    await alterHooks.run(webServiceObservationHook, null, { request, response });
  } catch {
    // Diagnostics must never refuse a request or expose its contents on failure.
  }
  next();
};
