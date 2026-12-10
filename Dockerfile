# syntax=docker/dockerfile:1

# ============================================================================
# Sirius — production Docker image
# ----------------------------------------------------------------------------
# Multi-stage build:
#   1. builder  — installs all deps (incl. the toolchain for native modules
#                 like bcrypt), builds the Vite client and the esbuild server
#                 bundle, then prunes dev dependencies.
#   2. runtime  — a lean image with only production node_modules + dist/.
#
# docker/Dockerfile.universal is authoritative. This file and the other named
# variants are ordinary, byte-identical copies; see docs/operations/docker-build-variants.md.
# The selected Dockerfile's ignore file filters source BEFORE COPY and discovery.
#
# This database-free build runs Vite (which regenerates component discovery)
# followed by esbuild, matching package.json's build instructions. It never
# runs db:push. Database migrations and drift validation happen at server
# startup, not while building the image.
#
# ----------------------------------------------------------------------------
# BUILD
#   docker build \
#     -f docker/Dockerfile.universal \
#     --build-arg VITE_CLERK_PUBLISHABLE_KEY=pk_live_xxx \
#     -t sirius:latest .
#
#   VITE_CLERK_PUBLISHABLE_KEY is baked into the client bundle at build time
#   (it is a publishable, non-secret Clerk key). Omit it if Clerk is not used.
#
# RUN
#   docker run -p 5000:5000 \
#     -e DATABASE_URL="postgres://..." \
#     -e SESSION_SECRET="..." \
#     -e SERVICE_ROLE="static,api-ws" \
#     sirius:latest
#
# REQUIRED runtime environment variables (provide via `-e` / your deploy):
#   - DATABASE_URL          PostgreSQL / Neon connection string (required)
#   - PORT                  Port to listen on (optional, default 5000)
#   - SESSION_SECRET        Express session signing secret
#   - SERVICE_ROLE          Optional comma-separated runtime selector:
#                           static (SPA/assets), api-user (application API),
#                           api-ws (/api/ws). Unset runs all three roles.
#                           This chooses behavior in this one image; it does
#                           NOT require separate images, ports, or commands.
#   OPTIONAL, depending on which features/components are enabled:
#   - Clerk:        CLERK_SECRET_KEY (+ VITE_CLERK_PUBLISHABLE_KEY at build)
#   - Stripe:       STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET
#   - Object store: AWS_*/GCS credentials as configured
#   - SAML/Okta/OAuth and any SITESPECIFIC_* values used by your deployment
#   Provide whatever your enabled feature set requires — these are read from
#   the environment at runtime and are NOT baked into the image.
#
# RESTART POLICY (required for the in-app Restart button)
#   The admin page at /admin/restart lets an operator restart the app. A
#   process can only ever end itself: "Restart" shuts down cleanly and exits
#   with code 75. Something OUTSIDE the container must start the replacement.
#
#     docker run --restart unless-stopped ...   # recommended
#     docker run --restart always ...           # also fine
#     docker run --restart on-failure ...       # fine — exit 75 is non-zero
#     docker run ...                            # NO restart policy: pressing
#                                               # Restart takes the site down
#                                               # and it STAYS down until
#                                               # someone starts it again.
#
#   Under an ECS service or a Kubernetes deployment the replacement is started
#   for you and no flag is needed. A container's restart policy cannot be read
#   from inside the container, so when the app cannot establish that it is
#   supervised, the page says so and demands a typed confirmation.
#
# CAVEAT: features that rely on `puppeteer-core` (e.g. some PDF generation)
# need a Chromium binary in the container. This image does not install one.
# If you use those features, install Chromium and set PUPPETEER_EXECUTABLE_PATH
# (or switch to full `puppeteer`) in a derived image.
# ============================================================================


# ----------------------------------------------------------------------------
# Stage 1: builder
# ----------------------------------------------------------------------------
FROM node:24.22.3-bookworm-slim AS builder

# Toolchain required to compile native modules (bcrypt, bufferutil).
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Node 24.22.3 supplies npm 11.19.1. No global npm upgrade is
# needed for the old npm 10 exit-handler bug. Assert the bundled versions
# instead of installing an unbounded npm major.
RUN test "$(node --version)" = "v24.22.3" && test "$(npm --version)" = "11.19.1"

WORKDIR /app

# Install dependencies first (better layer caching). Full install incl. dev
# dependencies because Vite/esbuild/etc. are devDependencies.
# The sanity check makes an incomplete install fail the layer loudly instead
# of being cached as DONE: the build toolchain binaries must exist.
COPY package.json package-lock.json ./
RUN npm ci \
    && test -x node_modules/.bin/vite \
    && test -x node_modules/.bin/esbuild

# Copy the rest of the source needed to build (client, server, shared,
# scripts, and the build config files). The selected Dockerfile's adjacent
# .dockerignore contains the complete Universal baseline plus approved exclusions.
COPY . .

# Publishable Clerk key is compiled into the client bundle at build time.
ARG VITE_CLERK_PUBLISHABLE_KEY=""
ENV VITE_CLERK_PUBLISHABLE_KEY=${VITE_CLERK_PUBLISHABLE_KEY}
ENV NODE_ENV=production

# Build the client (-> dist/public) and the server bundle (-> dist/*.js).
# Vite regenerates discovery from the filtered source before either compiler
# consumes generated imports. No database connection or schema push is needed.
#
# The heap ceiling is pinned rather than inherited: Node's default is derived
# from the machine's memory, so the same build succeeds on a laptop and dies
# with "Reached heap limit" on a smaller CI runner. Pinning it means the
# ceiling is a number in this file that we raise deliberately, not a property
# of whoever's machine ran the build. (`npm run check` pins its own for the
# same reason — see package.json.)
RUN NODE_OPTIONS=--max-old-space-size=4096 npx vite build \
    && NODE_OPTIONS=--max-old-space-size=4096 npx esbuild server/production-entry.ts server/app-init.ts \
        --platform=node --packages=external --bundle --format=esm \
        --splitting --outdir=dist

# Drop dev dependencies so only production node_modules carry over. The
# already-compiled native modules (bcrypt) are retained.
RUN npm prune --omit=dev


# ----------------------------------------------------------------------------
# Stage 2: runtime
# ----------------------------------------------------------------------------
FROM node:24.22.3-bookworm-slim AS runtime

ENV NODE_ENV=production
# Default port; override with -e PORT=...
ENV PORT=5000

WORKDIR /app

# Copy only what is needed to run the compiled server.
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package.json ./package.json

# Run as the unprivileged user that ships with the node image.
USER node

EXPOSE 5000

# One container health check, routed to the status address owned by its selected
# role. SERVICE_ROLE still selects runtime behavior only; the image, port and
# command stay the same for every composition.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD node -e "const r=(process.env.SERVICE_ROLE||'static,api-ws,api-user').split(',').map(x=>x.trim());const p=r.includes('static')?'/health':r.includes('api-ws')?'/api/ws/health':'/api/health';fetch('http://127.0.0.1:'+(process.env.PORT||5000)+p).then(x=>process.exit(x.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/production-entry.js"]
