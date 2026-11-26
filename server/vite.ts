import express, { type Express } from "express";
import fs from "fs";
import path from "path";
import { type Server } from "http";
import { nanoid } from "nanoid";
import { componentDocumentPolicy } from "./services/component/document-policy";
import { redactSensitiveUrlQuery } from "./utils/redact-url-query";
import { classifySystemServicePath } from "@shared/system-service-roles";
import { developmentAssets } from "./development-assets";

/** Install only after API routes and their guards, before any frontend handler. */
function installUnmatchedApiHandler(app: Express) {
  app.use((req, res, next) => {
    // Use the same segment boundaries as service ownership: /apiary is a
    // frontend address, while /api itself and all /api/... paths are APIs.
    if (classifySystemServicePath(req.path) === "static") return next();
    res.status(404).json({
      error: "Not Found",
      code: "API_NOT_FOUND",
      message: "API endpoint not found",
    });
  });
}

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

export async function setupVite(app: Express, server: Server) {
  app.use(componentDocumentPolicy);
  installUnmatchedApiHandler(app);

  // vite and its config are imported lazily so that this module can be loaded
  // in production (where only `serveStatic` is used) without pulling in the
  // `vite` package or `../vite.config` — both of which are dev-only and are
  // NOT installed in the production container. A top-level `import ... from
  // "vite"` here made `dist/app-init.js` (which imports `serveStatic`) fail
  // at load time with ERR_MODULE_NOT_FOUND when devDependencies are absent.
  const { createServer: createViteServer, createLogger } = await import("vite");
  const viteConfig = (await import("../vite.config")).default;
  const viteLogger = createLogger();

  const serverOptions = {
    ...viteConfig.server,
    middlewareMode: true,
    hmr: {
      ...(typeof viteConfig.server?.hmr === "object" ? viteConfig.server.hmr : {}),
      server,
    },
    allowedHosts: true as const,
  };

  const vite = await createViteServer({
    ...viteConfig,
    configFile: false,
    customLogger: {
      ...viteLogger,
      error: (msg, options) => {
        if (msg.includes("Cannot set headers after they are sent")) {
          viteLogger.warn(msg, options);
          return;
        }
        viteLogger.error(msg, options);
        // Vite also logs browser console errors here. Keep the dev server
        // alive so a client warning or recoverable transform error cannot
        // stop the application; Vite still reports it in logs/the overlay.
      },
    },
    server: serverOptions,
    appType: "custom",
  });

  developmentAssets.attach((req, res, next) => vite.middlewares(req, res, next));
  app.use(vite.middlewares);
  app.use("*", async (req, res, next) => {
    const url = req.originalUrl;

    try {
      const clientTemplate = path.resolve(
        import.meta.dirname,
        "..",
        "client",
        "index.html",
      );

      // always reload the index.html file from disk incase it changes
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`,
      );
      const page = await vite.transformIndexHtml(url, template);
      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
}

export function serveStatic(app: Express) {
  app.use(componentDocumentPolicy);
  const distPath = path.resolve(import.meta.dirname, "public");

  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  installUnmatchedApiHandler(app);
  app.use(express.static(distPath));

  // fall through to index.html if the file doesn't exist
  const indexHtml = path.resolve(distPath, "index.html");
  app.use("*", (req, res) => {
    // An async Set-Cookie (session persistence on an authenticated request)
    // can flush the response headers while res.sendFile() is still doing its
    // async fs.stat. When send() then goes to write headers it throws
    // ERR_HTTP_HEADERS_SENT from inside its own stream — bypassing the Express
    // error handler and surfacing to the user as a white "Internal Server
    // Error" page. Guard before sending, and pass a callback so any streaming
    // error is handled cleanly instead of crashing the response.
    if (res.headersSent) {
      return;
    }
    res.sendFile(indexHtml, (err) => {
      if (!err) return;
      const code = (err as NodeJS.ErrnoException & { status?: number }).code;
      log(
        `index.html send failed: ${req.method} ${redactSensitiveUrlQuery(req.originalUrl)} headersSent=${res.headersSent} code=${code ?? "unknown"}`,
        "static",
      );
      if (res.headersSent) {
        try {
          res.end();
        } catch {
          // socket already torn down — nothing more to do
        }
      } else {
        res.status((err as NodeJS.ErrnoException & { status?: number }).status ?? 500).end();
      }
    });
  });
}
