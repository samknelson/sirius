import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import runtimeErrorOverlay from "@replit/vite-plugin-runtime-error-modal";
import { generateOptionalComponents } from "./scripts/optional-components.ts";
import { componentBrowserBootstrap } from "./scripts/component-browser-bootstrap";

generateOptionalComponents();
import { personalDisplaysPlugin } from "./scripts/build/personal-displays";

const clerkProdKey = process.env.VITE_CLERK_PUBLISHABLE_KEY_PROD;

export default defineConfig({
  plugins: [
    componentBrowserBootstrap(),
    personalDisplaysPlugin(),
    react(),
    runtimeErrorOverlay(),
    ...(process.env.NODE_ENV !== "production" &&
    process.env.REPL_ID !== undefined
      ? [
          await import("@replit/vite-plugin-cartographer").then((m) =>
            m.cartographer(),
          ),
          await import("@replit/vite-plugin-dev-banner").then((m) =>
            m.devBanner(),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
    },
  },
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    // Avoid concurrent gzip buffers on the small publishing builder. This
    // changes only the size report, not generated assets or HTTP compression.
    reportCompressedSize: false,
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: false,
    hmr: {
      path: "/__vite_hmr",
      ...(process.env.REPL_ID && {
        clientPort: 443,
        protocol: "wss" as const,
      }),
    },
    fs: {
      strict: true,
      deny: ["**/.*", "**/scratch/**", "**/docs/audits/security/**"],
    },
  },
});
