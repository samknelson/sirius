import {
  QUICKSEARCH_MIN_QUERY_LENGTH,
  runQuicksearch,
  userHasQuicksearch
} from "./chunk-EMD2AXM5.js";
import "./chunk-QC6IIIMJ.js";
import "./chunk-DNYWIE5L.js";
import "./chunk-4IM5HZUL.js";
import "./chunk-AUPSOE3E.js";
import "./chunk-MDAB2VDS.js";
import {
  getEffectiveUser,
  init_masquerade
} from "./chunk-NF2H36KS.js";
import {
  QUICKSEARCH_FLOOD_EVENT,
  init_constants
} from "./chunk-QITYKK2B.js";
import "./chunk-DA4NP7OA.js";
import "./chunk-BOZQXWU3.js";
import "./chunk-GXL5MAOX.js";
import {
  checkFlood,
  init_service,
  recordFloodEvent
} from "./chunk-6IQHZ5RZ.js";
import "./chunk-PQGL4OB5.js";
import "./chunk-ZCCRDS4B.js";
import "./chunk-AEREPK3C.js";
import "./chunk-OG3LKGEB.js";
import "./chunk-ENP6X6TC.js";
import "./chunk-23KCD6S2.js";
import "./chunk-VFQKRVXE.js";
import "./chunk-A724DKHD.js";
import "./chunk-RXS2ZUZL.js";
import "./chunk-ETPTI6OW.js";
import "./chunk-I6KJBDFJ.js";
import "./chunk-D7ZWKCTG.js";
import "./chunk-BZPZVCX3.js";
import "./chunk-FG6VY5O7.js";
import "./chunk-HN6H6RFX.js";
import "./chunk-75MDI2AZ.js";
import "./chunk-5NW7UXUA.js";
import "./chunk-VFJF2TO2.js";
import "./chunk-LTVTB7BY.js";
import "./chunk-7WLAAWRF.js";
import "./chunk-MGMNK4CV.js";
import "./chunk-3FHWSXAG.js";
import "./chunk-467LYBH2.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import "./chunk-3S4U5QUF.js";
import "./chunk-HVPAGSF3.js";
import "./chunk-7LNVDT3B.js";
import "./chunk-2UOXFU6C.js";
import "./chunk-CGUPOOHA.js";
import "./chunk-LZMCWIKB.js";
import "./chunk-SXDM5BWQ.js";
import "./chunk-FJFQW5GF.js";
import "./chunk-YNIAVKDD.js";
import "./chunk-Z2MP52HR.js";
import "./chunk-6SNW5URQ.js";
import "./chunk-PQQP2OFH.js";
import "./chunk-H7IBZGHH.js";
import "./chunk-HX3DTMN4.js";
import "./chunk-R4ZCV5SP.js";

// server/modules/system/quicksearch.ts
import { z } from "zod";
init_masquerade();
init_service();
init_constants();
init_logger();
var searchBodySchema = z.object({
  // A search term is user content: it belongs in the body, never in a URL that
  // ends up in access logs, browser history or a Referer header. An SSN or a
  // worker's name is exactly the sort of string that must not be logged as a
  // side effect of searching for it.
  q: z.string().max(200)
});
function registerQuicksearchRoutes(app, requireAuth) {
  app.get("/api/quicksearch/available", requireAuth, async (req, res) => {
    try {
      const { dbUser } = await getEffectiveUser(req.session, req.user);
      if (!dbUser) return res.status(401).json({ message: "Not authenticated" });
      res.json({ available: await userHasQuicksearch(dbUser) });
    } catch (error) {
      logger.error("Failed to resolve quicksearch availability", {
        service: "quicksearch",
        error: error instanceof Error ? error.message : String(error)
      });
      res.status(500).json({ message: "Failed to resolve quicksearch availability" });
    }
  });
  app.post("/api/quicksearch", requireAuth, async (req, res) => {
    try {
      const parsed = searchBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "A search term is required" });
      }
      const { dbUser } = await getEffectiveUser(req.session, req.user);
      if (!dbUser) return res.status(401).json({ message: "Not authenticated" });
      try {
        const flood = await checkFlood(QUICKSEARCH_FLOOD_EVENT, {
          userId: dbUser.id,
          ip: req.ip
        });
        if (!flood.allowed) {
          return res.status(429).json({
            message: "Too many searches. Wait a moment and try again."
          });
        }
        await recordFloodEvent(QUICKSEARCH_FLOOD_EVENT, { userId: dbUser.id, ip: req.ip });
      } catch (floodError) {
        logger.warn("Quicksearch flood check failed; allowing the search", {
          service: "quicksearch",
          error: floodError instanceof Error ? floodError.message : String(floodError)
        });
      }
      const query = parsed.data.q.trim();
      if (query.length < QUICKSEARCH_MIN_QUERY_LENGTH) {
        return res.json({ query, groups: [], failures: [] });
      }
      res.json(await runQuicksearch(dbUser, query));
    } catch (error) {
      logger.error("Quicksearch failed", {
        service: "quicksearch",
        error: error instanceof Error ? error.message : String(error)
      });
      res.status(500).json({ message: "Search failed" });
    }
  });
}
export {
  registerQuicksearchRoutes
};
