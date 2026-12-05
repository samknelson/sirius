# Opt-in browser-backed PDFs in Docker

**Audience:** build/release operators. **Update when:** PDF renderers, browser
dependencies or derived-image recipe changes. Maintained opt-in procedure;
ordinary images must remain browser-free.

The ordinary Universal and site-specific images intentionally contain
**no browser**. Use this derived image only for a runtime that needs BTU
card-check PDFs. No deployment configuration is changed automatically.

## PDF path inventory

| Path | Renderer and browser requirement |
| --- | --- |
| `server/plugins/wc-vendors/plugins/btu-cardcheck.ts` | The only server browser launch: the `sitespecific.btu.cardcheck.login` vendor operation launches `puppeteer-core`; `sitespecific.btu.cardcheck.fetch` navigates the authenticated session, calls `page.pdf({format: "Letter", printBackground: true})`, then combines the page and same-origin PDF attachments with `pdf-lib`. Needs Chrome. |
| `server/utils/pdfGenerator.ts`, called by `server/modules/ledger/ea.ts` | Invoice generation uses server-side `pdfmake` and standard PDF fonts. No Chrome. |
| `client/src/lib/pdf-export.ts`, used by employer organizing and missing-cardcheck pages | Client-side `pdfmake` with embedded fonts and a download in the user's browser. No server Chrome. |

`pdf-lib` attachment merging does not itself launch a browser. There are no
other Puppeteer launch sites in application source at the time of this inventory.

## Build locally (no publish or deploy)

Run from the repository root, with Docker Engine and network access to the
Node/Debian image registries, npm, Debian package mirrors and Google's Chrome
for Testing download service:

```sh
# Build the normal parent, with its normal component selection.
docker build -f docker/Dockerfile.universal -t sirius:universal .

# Explicit opt-in: add a browser to that already-built parent.
docker build -f docker/Dockerfile.pdf \
  --build-arg BASE_IMAGE=sirius:universal -t sirius:universal-pdf .

# Repeat the built-in credential-free smoke check without starting the app:
docker run --rm --network none sirius:universal-pdf node docker/pdf-smoke.mjs
```

For a site-specific parent, first build it with its existing recipe/ignore
file, then set `BASE_IMAGE` to that local tag:

```sh
docker build -f docker/Dockerfile.t631 -t sirius:t631 .
docker build -f docker/Dockerfile.pdf \
  --build-arg BASE_IMAGE=sirius:t631 -t sirius:t631-pdf .
```

The layer does not recompile or copy application source, change component
selection, add credentials, or modify any standard recipe. Its tiny dedicated
ignore file under `docker/` permits only the public smoke fixture and explicitly
excludes `/scratch/`; it intentionally does not
follow the full application variants' baseline-plus-exclusions convention.
This recipe is not another byte-identical universal copy.

**Supported platform: Linux amd64**, on the existing Debian Bookworm Node
runtime. Chrome for Testing does not provide a Linux arm64 binary. The build
refuses a non-amd64 parent; it does not silently download an incompatible
browser or choose an unrelated distro Chromium version. Cross-building with
`--platform linux/amd64` requires an amd64-capable builder/emulation and an
amd64 runtime.

The image installs the exact Chrome for Testing revision declared by the
parent's installed, lockfile-resolved `puppeteer-core` (currently Chrome
145.0.7632.46 for Puppeteer 24.37.2), using its existing
`@puppeteer/browsers` installer and that browser's Debian dependency list.
Fonts and CA certificates are installed, the browser is readable/executable
by `node`, and `PUPPETEER_EXECUTABLE_PATH` is set to the stable symlink
`/usr/local/bin/sirius-chrome`. No full `puppeteer` package is added.
The installer and PDF smoke check must succeed or the image build fails.

Browser binaries are not committed to this repository. Rebuild the parent and
derived image together when upgrading Puppeteer/browser security versions.
Debian dependencies receive updates on an uncached rebuild; rebuilding alone
does not advance the Chrome revision independently of Puppeteer.

## Runtime configuration

Use the same application command, environment, port mapping, restart policy
and role selection as the parent, substituting the opt-in image tag.
The parent command, role-aware health check, work directory and port are
inherited. Package installation alone uses root; both the build smoke check
and application runtime use **`USER node`**.

BTU executable selection is:

1. A nonblank **Chromium Path** in the BTU web-client connection.
2. The registered **`PUPPETEER_EXECUTABLE_PATH`** environment setting.
3. A clear configuration refusal before launch if neither is set.

`puppeteer-core` does not read this environment variable automatically; the
BTU adapter explicitly resolves it and passes `executablePath`. Existing
explicit paths retain precedence. If a migrated connection still contains
an old `/nix/store/.../chromium` path, **clear that connection field** to use
the image default, or change it to `/usr/local/bin/sirius-chrome`. Simply
setting the environment variable does not override a saved explicit path.
New browser sessions pick up changes; already-open sessions keep their browser.
The image does not provision a BTU account, enable a component, or remove
normal vendor credential requirements for real operations.

The production BTU launcher already uses `--no-sandbox`,
`--disable-setuid-sandbox` and `--disable-dev-shm-usage`; the smoke check uses
the same flags. **Non-root does not restore Chrome's disabled sandbox.**
Use normal container isolation, do not add `--privileged` or `SYS_ADMIN`, and
restrict the workload to trusted configured sites. Enabling the browser
sandbox would be a separate runtime/security change, not part of this image.

## What verification proves

The build executes `docker/pdf-smoke.mjs` with the installed production
`puppeteer-core` and matched browser, as the non-root runtime user. It prints
synthetic local HTML using the BTU Letter/background options, verifies a PDF
header and a parseable single 612×792-point page, and copies/saves it through
`pdf-lib` as the real card-check path does. Browser page requests are blocked;
no database, credentials, vendor page or live attachment is used. The runtime
command above repeats it with Docker networking disabled. It writes no files.

This verifies browser launch, runtime libraries/fonts, PDF printing and merge
compatibility, not BTU login credentials, remote markup or attachment access.
The focused existing maintenance/vendor harness also covers explicit path
precedence, omitted/blank path fallback, missing-path refusal and maintenance
mode refusing before browser launch.

### Verified locally — 2026-11-27

Both root-context Docker builds above succeeded with Docker Engine 27.5.1.
The derived image's build-time smoke and its repeated `--network none` run
each reported Chrome 145.0.7632.46, UID 1000 and a parseable 19,004-byte
single-page Letter PDF after merging. Image inspection confirmed the same
`node` user, command, work directory, health check and exposed ports as the
universal parent. The parent remained browser-free, and all six ordinary
Dockerfiles were unchanged. All 48 tests in the focused maintenance/vendor
harness passed. No application/database startup, live vendor credentials,
image push or deployment was used for this verification.
