import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import puppeteer from "puppeteer-core";

// Isolated browser fixture: no application server, database, environment file,
// credentials or provider is loaded. Unexpected networking fails closed.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
await mkdir("scratch/verification", { recursive: true });
const screenshotDirectory = await mkdtemp(path.join("scratch/verification", "sirius-config-navigation-"));
console.log(`Browser evidence: ${screenshotDirectory}`);
const executablePath = process.env.CHROMIUM_PATH || [
  "/repl/tools/bin/chromium",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].find(existsSync);
assert.ok(executablePath, "Set CHROMIUM_PATH to a local Chromium executable");

const server = await createServer({
  configFile: false,
  envFile: false,
  root,
  cacheDir: path.join(root, "node_modules/.vite-config-navigation-browser"),
  optimizeDeps: {
    entries: [path.join(root, "tests/config-navigation/browser.html")],
    holdUntilCrawlEnd: false,
  },
  plugins: [react(), {
    name: "config-navigation-browser-entry",
    configureServer(viteServer) {
      viteServer.middlewares.use((request, _response, next) => {
        if (request.url && !request.url.startsWith("/api/")
          && !request.url.startsWith("/tests/")
          && !request.url.startsWith("/@")
          && !request.url.startsWith("/node_modules/")
          && !request.url.includes(".")) {
          request.url = "/tests/config-navigation/browser.html";
        }
        next();
      });
    },
  }],
  resolve: {
    alias: {
      "@": path.join(root, "client/src"),
      "@shared": path.join(root, "shared"),
    },
  },
  server: {
    host: "127.0.0.1",
    port: Number(process.env.CONFIG_NAV_BROWSER_PORT || 5191),
    strictPort: true,
    hmr: false,
  },
});

const enabledComponents = [
  "trust.elections",
  "ledger",
  "event",
  "dispatch",
].map(componentId => ({ componentId, enabled: true }));

function fixture(pathname) {
  if (pathname === "/api/auth/user") {
    return {
      user: {
        id: "config-nav-admin", email: "config-nav@example.invalid",
        firstName: null, lastName: null, isActive: true,
      },
      permissions: ["admin", "staff"],
      components: enabledComponents.map(component => component.componentId),
      masquerade: { isMasquerading: false },
      timezone: {
        systemTimeZone: "UTC",
        userTimeZone: null,
        allowUserTimezones: false,
      },
    };
  }
  if (pathname === "/api/components/config") return enabledComponents;
  if (pathname === "/api/catalogs/plugin-kinds") {
    return { catalog: { id: "plugin-kinds", name: "Plugin Kinds", entries: [] } };
  }
  if (pathname.startsWith("/api/access/policies/")) return { access: { granted: true } };
  if (pathname === "/api/catalogs/options-lists") {
    return {
      catalog: {
        id: "options-lists",
        name: "Options Lists",
        entries: [
          {
            id: "gender",
            name: "Gender",
            description: "Gender options",
            component: "core",
            detail: { pluralName: "Genders", bespokePath: null },
          },
          {
            id: "event-type",
            name: "Event Type",
            description: "Event type options",
            component: "event",
            detail: { pluralName: "Event Types", bespokePath: "/config/event-types" },
          },
        ],
      },
    };
  }
  throw new Error(`Unexpected API request: ${pathname}`);
}

async function box(page, selector) {
  return page.$eval(selector, element => {
    const rect = element.getBoundingClientRect();
    return {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      width: rect.width,
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    };
  });
}

async function navigate(page, pathname) {
  await page.evaluate(next => {
    history.pushState(null, "", next);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, pathname);
  await page.waitForFunction(expected =>
    document.querySelector('[data-testid="fixture-location"]')?.textContent === expected,
  {}, pathname);
}

async function waitForAbsent(page, selector) {
  await page.waitForFunction(value => !document.querySelector(value), {}, selector);
}

async function setDarkMode(page, dark) {
  await page.evaluate(enabled => {
    document.documentElement.classList.toggle("dark", enabled);
  }, dark);
}

async function waitForSidebarWidth(page, expectedWidth) {
  await page.waitForFunction(width => {
    const sidebar = document.querySelector('aside[aria-label="Configuration menu"]');
    return sidebar && Math.round(sidebar.getBoundingClientRect().width) === width;
  }, {}, expectedWidth);
}

async function waitForPendingCatalog(readPending, timeout = 5_000) {
  const deadline = Date.now() + timeout;
  while (!readPending()) {
    if (Date.now() >= deadline) {
      throw new Error("Timed out waiting for the fixture catalog request");
    }
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  return readPending();
}

let browser;
let diagnosticPage;
const failures = [];
let pendingCatalogRequest = null;
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.config.server.port}`;
  browser = await puppeteer.launch({
    executablePath,
    headless: true,
    pipe: true,
    timeout: 60_000,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage();
  diagnosticPage = page;
  await page.evaluateOnNewDocument(() => {
    window.__initialConfigPreference = localStorage.getItem("configuration-menu-open");
  });
  page.on("pageerror", error => failures.push(error.message));
  await page.setRequestInterception(true);
  page.on("request", async request => {
    const url = new URL(request.url());
    if (url.origin !== origin) {
      failures.push(`Unexpected external request ${url.origin}`);
      return request.abort();
    }
    if (!url.pathname.startsWith("/api/")) return request.continue();
    try {
      // Hold the dynamic catalog until the test has observed its honest
      // loading state. All other answers still use the real production hooks.
      if (url.pathname === "/api/catalogs/options-lists" && !pendingCatalogRequest) {
        pendingCatalogRequest = request;
        return;
      }
      await request.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(fixture(url.pathname)),
      });
    } catch (error) {
      failures.push(error.message);
      await request.abort();
    }
  });

  await page.setViewport({ width: 1280, height: 760, deviceScaleFactor: 1 });
  await page.goto(`${origin}/fixture-configuration/detail-fixture`, {
    waitUntil: "domcontentloaded",
    timeout: 90_000,
  });
  await page.waitForSelector('[data-testid="nav-config-rail-fixture"]');
  assert.equal(await page.evaluate(() => window.__initialConfigPreference), null,
    "the first load starts with no saved configuration menu preference");
  assert.equal(
    await page.$eval('[data-testid="fixture-location"]', node => node.textContent),
    "/fixture-configuration/detail-fixture",
    "direct descendants load inside the configuration boundary",
  );
  assert.equal(await page.$$eval('aside[aria-label="Configuration menu"]', nodes => nodes.length), 1,
    "nested configuration layouts must render one sidebar");

  // Access filtering and dynamic catalog resolution both run through the real
  // hooks. The deferred fixture response makes loading -> error -> retry ->
  // ready deterministic in both expanded and flyout renderers.
  const desktopToggle = '[data-testid="button-configuration-menu-desktop"]';
  const sidebarSelector = 'aside[aria-label="Configuration menu"]';
  const assertViewportControl = async () => {
    // Bounding boxes do not auto-scroll, unlike click/focus/visibility helpers.
    await page.waitForFunction(() => {
      const aside = document.querySelector('aside[aria-label="Configuration menu"]');
      const toggle = aside?.querySelector('[data-testid="button-configuration-menu-desktop"]');
      if (!toggle) return false;
      const rect = toggle.getBoundingClientRect();
      const sidebar = aside.getBoundingClientRect();
      return rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight
        && Math.abs(sidebar.bottom - innerHeight) <= 1;
    }).catch(async error => {
      console.error("Viewport control geometry", await box(page, desktopToggle),
        await box(page, sidebarSelector), await box(page, "#site-header"),
        await page.evaluate(() => ({ scrollY, height: innerHeight,
          offset: document.querySelector("aside")?.parentElement?.style.cssText })));
      throw error;
    });
    const toggle = await box(page, desktopToggle);
    assert.ok(toggle.top >= 0 && toggle.bottom <= page.viewport().height,
      "the desktop control is inside the viewport without scrolling it into view");
  };
  const assertBottomControl = async (label, state) => {
    assert.deepEqual(await page.$eval(sidebarSelector, aside => {
      const toggle = aside.querySelector('[data-testid="button-configuration-menu-desktop"]');
      const nav = aside.querySelector('[data-testid="configuration-nav-scroll"]');
      return {
        lastControl: [...aside.querySelectorAll("button, a")].filter(element => element.getClientRects().length).at(-1) === toggle,
        afterSections: !!toggle && !!nav && !!(nav.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING),
        noHomeLink: !aside.querySelector('a[href="/config"]'),
        label: toggle?.getAttribute("aria-label"),
        expanded: toggle?.getAttribute("aria-expanded"),
      };
    }), {
      lastControl: true,
      afterSections: true,
      noHomeLink: true,
      label,
      expanded: state,
    }, `${label} follows the section list without a home link`);
  };
  await assertBottomControl("Expand configuration menu", "false");
  assert.equal(await page.evaluate(() => scrollY), 0, "initial load has not scrolled");
  await waitForSidebarWidth(page, 56);
  await assertViewportControl();
  assert.equal((await box(page, sidebarSelector)).top, (await box(page, "#site-header")).bottom,
    "sidebar starts below the shared header");
  assert.equal(await page.$eval('[data-testid="nav-config-rail-fixture"]', node => node.getAttribute("aria-label")),
    "Fixture configuration", "first-load rail sections have accessible names");
  await page.click(desktopToggle);
  await waitForSidebarWidth(page, 256);
  await assertBottomControl("Collapse configuration menu", "true");
  assert.equal(await page.evaluate(() => localStorage.getItem("configuration-menu-open")), "true",
    "expanding saves the explicit desktop choice");
  await page.click('[data-testid="nav-config-dropdown-lists"]');
  await page.waitForSelector('[data-testid="text-dropdown-lists-loading"]');
  assert.match(
    await page.$eval('[data-testid="text-dropdown-lists-loading"]', node => node.textContent),
    /Loading/,
    "dynamic sections expose their loading status",
  );
  await page.click(desktopToggle);
  await waitForSidebarWidth(page, 56);
  await assertViewportControl();
  await page.click('[data-testid="nav-config-rail-dropdown-lists"]');
  const dropdownFlyout = '[data-testid="configuration-flyout-dropdown-lists"]';
  await page.waitForSelector(`${dropdownFlyout} [data-testid="text-dropdown-lists-loading"]`);
  await (await waitForPendingCatalog(() => pendingCatalogRequest)).respond({
    status: 503,
    contentType: "application/json",
    body: JSON.stringify({ message: "Fixture catalog unavailable" }),
  });
  pendingCatalogRequest = null;
  await page.waitForSelector(`${dropdownFlyout} [data-testid="text-dropdown-lists-error"]`);
  assert.match(
    await page.$eval(`${dropdownFlyout} [data-testid="text-dropdown-lists-error"]`,
      node => node.textContent),
    /Couldn't load/,
    "dynamic flyouts expose their error status",
  );
  await page.evaluate(() => window.retryConfigurationCatalog?.());
  await (await waitForPendingCatalog(() => pendingCatalogRequest)).respond({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(fixture("/api/catalogs/options-lists")),
  });
  pendingCatalogRequest = null;
  await page.waitForSelector(`${dropdownFlyout} [data-testid="nav-config-options-gender"]`);
  await page.keyboard.press("Escape");
  await waitForAbsent(page, dropdownFlyout);
  await page.click(desktopToggle);
  await waitForSidebarWidth(page, 256);
  await page.click('[data-testid="nav-config-fixture"]');
  await page.waitForSelector('[data-testid="nav-config-fixture-long-label"]');
  assert.ok(await page.$('[data-testid="nav-config-fixture-long-label"]'),
    "contributed entries are visible");
  await page.click('[data-testid="nav-config-dropdown-lists"]');
  await page.waitForSelector('[data-testid="nav-config-options-gender"]');
  assert.equal(
    await page.$eval('[data-testid="nav-config-options-gender"]', node => node.textContent.trim()),
    "Gender",
    "catalog-derived entries are rendered under the dynamic section",
  );
  await page.click('[data-testid="nav-config-ledger"]');
  assert.equal(await page.$eval('[data-testid="nav-config-ledger"]', node => node.getAttribute("aria-expanded")), "true");
  assert.equal(await page.$eval('[data-testid="nav-config-dropdown-lists"]', node => node.getAttribute("aria-expanded")), "false",
    "opening Ledger closes Dropdown Lists");
  await page.click('[data-testid="nav-config-dropdown-lists"]');
  assert.equal(await page.$eval('[data-testid="nav-config-ledger"]', node => node.getAttribute("aria-expanded")), "false",
    "opening Dropdown Lists closes Ledger");

  // A fixture-only subsection exercises the production recursive renderer.
  await page.click('[data-testid="nav-config-fixture"]');
  await page.click('[data-testid="nav-config-fixture-subsection"]');
  await page.waitForSelector('[data-testid="nav-config-fixture-subsection-destination"]');
  await navigate(page, "/fixture-configuration/subsection-fixture");
  assert.equal(
    await page.$eval('[data-testid="nav-config-fixture-subsection"]',
      node => node.getAttribute("aria-expanded")),
    "true",
    "navigation opens an active subsection ancestor",
  );
  assert.equal(
    await page.$eval('[data-testid="nav-config-fixture-subsection-destination"]',
      node => node.getAttribute("aria-current")),
    "page",
    "the active subsection destination is exposed to assistive technology",
  );

  // Long production Trust labels wrap without colliding with icons or content.
  const trustItem = await box(page, '[data-testid="nav-config-fixture-long-label"]');
  const sidebar = await box(page, 'aside[aria-label="Configuration menu"]');
  assert.ok(trustItem.right <= sidebar.right && trustItem.scrollWidth <= trustItem.clientWidth,
    "long Trust labels remain within the sidebar");
  assert.equal(await page.$eval('aside[aria-label="Configuration menu"]', element =>
    element.scrollWidth <= element.clientWidth), true,
  "expanded sidebar has no horizontal overflow");

  await setDarkMode(page, false);
  await page.screenshot({
    path: path.join(screenshotDirectory, "config-navigation-light-expanded.png"),
  });

  // An active section remains user-collapsible, and a new destination opens its ancestor.
  await page.click('[data-testid="nav-config-fixture"]');
  assert.equal(await page.$('[data-testid="nav-config-fixture-root"]'), null,
    "active Trust section can be collapsed");
  await navigate(page, "/config/system-mode");
  await page.waitForSelector('[data-testid="nav-config-system-mode"]');
  assert.equal(
    await page.$eval('[data-testid="nav-config-system"]', node => node.getAttribute("aria-expanded")),
    "true",
    "a newly active destination opens its ancestor",
  );

  // Sidebar search filters accessible links, auto-expands matching sections and
  // subsections, shows an empty state on no matches, and restores prior section
  // open/closed state when cleared.
  const searchInput = '[data-testid="input-configuration-search"]';
  const searchClear = '[data-testid="button-clear-configuration-search"]';
  const searchEmpty = '[data-testid="text-configuration-search-empty"]';
  await page.waitForSelector(searchInput);
  assert.equal(
    await page.$eval('[data-testid="nav-config-fixture"]', node => node.getAttribute("aria-expanded")),
    "false",
    "fixture section starts collapsed before searching",
  );
  await page.type(searchInput, "Subsection");
  await page.waitForSelector('[data-testid="nav-config-fixture-subsection-destination"]');
  assert.equal(await page.$('[data-testid="nav-config-system"]'), null,
    "non-matching sections are hidden during search");
  assert.equal(
    await page.$eval('[data-testid="nav-config-fixture"]', node => node.getAttribute("aria-expanded")),
    "true",
    "matching section auto-expands during search",
  );
  assert.equal(
    await page.$eval('[data-testid="nav-config-fixture-subsection"]', node => node.getAttribute("aria-expanded")),
    "true",
    "matching subsection auto-expands during search",
  );
  await page.keyboard.press("ArrowDown");
  assert.equal(
    await page.evaluate(selector => document.activeElement === document.querySelector(selector),
      '[data-testid="nav-config-fixture-subsection-destination"]'),
    true,
    "ArrowDown from the search input moves focus directly to the first matching link",
  );
  await page.focus(searchInput);
  await page.keyboard.press("Escape");
  await waitForAbsent(page, searchClear);
  assert.equal(
    await page.$eval(searchInput, node => node.value),
    "",
    "Escape clears an active search query",
  );
  assert.equal(
    await page.evaluate(selector => document.activeElement === document.querySelector(selector), searchInput),
    true,
    "Escape keeps focus in the search input after clearing",
  );
  await page.waitForSelector('[data-testid="nav-config-system"]');
  assert.equal(
    await page.$eval('[data-testid="nav-config-system"]', node => node.getAttribute("aria-expanded")),
    "true",
    "clearing search restores previously open section",
  );
  assert.equal(
    await page.$eval('[data-testid="nav-config-fixture"]', node => node.getAttribute("aria-expanded")),
    "false",
    "clearing search restores previously closed section",
  );
  await page.type(searchInput, "zzzz-no-such-link");
  await page.waitForSelector(searchEmpty);
  assert.match(
    await page.$eval(searchEmpty, node => node.textContent),
    /No accessible configuration links match your search/,
    "empty search state renders inside the sidebar when nothing matches",
  );
  await page.keyboard.press("ArrowDown");
  assert.equal(
    await page.evaluate(selector => document.activeElement === document.querySelector(selector), searchInput),
    true,
    "ArrowDown keeps focus in the search input when no links match",
  );
  await page.click(searchClear);
  await waitForAbsent(page, searchEmpty);

  // The bottom toggle collapses to a persistent 56px rail.
  await page.focus(desktopToggle);
  await page.keyboard.press("Enter");
  assert.equal(await page.$eval(desktopToggle, node => node.getAttribute("aria-expanded")), "false");
  await waitForSidebarWidth(page, 56);
  await assertBottomControl("Expand configuration menu", "false");
  assert.equal(await page.$eval(sidebarSelector, aside => aside.scrollHeight <= aside.clientHeight), true,
    "the collapsed sidebar itself does not scroll");
  assert.equal(await page.$eval('[data-testid="configuration-nav-scroll"]',
    nav => nav.clientHeight > 0 && getComputedStyle(nav).overflowY === "auto"), true,
  "the collapsed icon list stays bounded and can scroll when contributions exceed its height");
  const railToggleTop = (await box(page, desktopToggle)).top;
  await page.evaluate(() => {
    document.querySelector("main").style.minHeight = "200vh";
    window.scrollTo(0, 200);
  });
  await page.waitForFunction(() => window.scrollY > 0);
  await assertViewportControl();
  assert.equal(Math.round((await box(page, desktopToggle)).top), Math.round(railToggleTop),
    "the collapsed rail stays fixed while the page scrolls");
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.querySelector("main").style.minHeight = "";
  });
  assert.equal(Math.round((await box(page, 'aside[aria-label="Configuration menu"]')).width), 56,
    "collapsed desktop navigation is a 56px rail");
  assert.ok(await page.$('[data-testid="nav-config-rail-system"]'),
    "collapsed rail exposes a trigger for each permitted section");
  assert.ok(await page.$('[data-testid="nav-config-rail-fixture"]'),
    "enabled component sections are available in the rail");
  assert.match(
    await page.$eval('[data-testid="nav-config-rail-system"]', node => node.className),
    /before:bg-primary/,
    "the active rail section has a persistent indicator",
  );

  // At a short desktop viewport, the rail scrolls independently while its
  // bottom control remains fixed, and flyouts stay within the available viewport.
  await page.setViewport({ width: 1280, height: 320, deviceScaleFactor: 1 });
  await assertViewportControl();
  const railScroll = '[data-testid="configuration-nav-scroll"]';
  assert.equal(await page.$eval(railScroll, node => node.scrollHeight > node.clientHeight), true,
    "the short rail has an independently scrollable section region");
  const railToggleBefore = await box(page, desktopToggle);
  await page.$eval(railScroll, node => {
    node.scrollTop = node.scrollHeight;
  });
  const railToggleAfter = await box(page, desktopToggle);
  assert.equal(Math.round(railToggleAfter.top), Math.round(railToggleBefore.top),
    "scrolling the short rail does not move its bottom control");
  assert.ok(railToggleAfter.top >= 0 && railToggleAfter.bottom <= 320,
    "the rail bottom control remains inside a short viewport");
  assert.ok(railToggleAfter.top >= (await box(page, railScroll)).bottom,
    "the collapsed navigation scrolls above the bottom control");
  await page.$eval(railScroll, node => {
    node.scrollTop = 0;
  });
  const systemRail = '[data-testid="nav-config-rail-system"]';
  const systemFlyout = '[data-testid="configuration-flyout-system"]';
  await page.focus(systemRail);
  await page.keyboard.press("Enter");
  await page.waitForSelector(systemFlyout);
  const shortFlyout = await box(page, systemFlyout);
  assert.ok(shortFlyout.top >= 0 && shortFlyout.bottom <= 320,
    "flyouts remain within a short viewport");
  assert.equal(await page.$eval(systemFlyout, node => node.getAttribute("aria-label")), "System");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(selector => {
    const active = document.activeElement;
    return active?.matches("a[href]") && !!active.closest(selector);
  }, systemFlyout), true, "Tab moves keyboard focus into flyout links");
  await page.keyboard.press("Escape");
  await waitForAbsent(page, systemFlyout);
  await page.setViewport({ width: 1280, height: 760, deviceScaleFactor: 1 });

  await page.screenshot({
    path: path.join(screenshotDirectory, "config-navigation-light-collapsed.png"),
  });

  // Rail flyouts support keyboard operation and restore focus on Escape.
  await page.focus(systemRail);
  await page.keyboard.press("Enter");
  await page.waitForSelector(systemFlyout);
  assert.equal(await page.$eval(systemRail, node => node.getAttribute("aria-expanded")), "true");
  assert.ok(await page.$(`${systemFlyout} [data-testid="nav-config-auth-settings"]`),
    "permitted links are present in a flyout");
  assert.equal(await page.$(`${systemFlyout} [data-testid="nav-admin-debug-event-bus"]`), null,
    "component-filtered links stay absent from a flyout");
  await page.screenshot({
    path: path.join(screenshotDirectory, "config-navigation-light-flyout.png"),
  });
  await page.keyboard.press("Escape");
  await waitForAbsent(page, systemFlyout);
  assert.equal(
    await page.evaluate(selector => document.activeElement === document.querySelector(selector), systemRail),
    true,
    "Escape closes the flyout and returns focus to its rail trigger",
  );

  // Outside interaction dismisses without changing location.
  await page.keyboard.press("Enter");
  await page.waitForSelector(systemFlyout);
  await page.click('[data-testid="fixture-page"]');
  await waitForAbsent(page, systemFlyout);
  assert.equal(
    await page.$eval('[data-testid="fixture-location"]', node => node.textContent),
    "/config/system-mode",
  );

  // Navigation and even selecting the already-active link dismiss flyouts.
  const trustRail = '[data-testid="nav-config-rail-fixture"]';
  const trustFlyout = '[data-testid="configuration-flyout-fixture"]';
  await page.click(trustRail);
  await page.waitForSelector(trustFlyout);
  assert.ok(await page.$(
    `${trustFlyout} [data-testid="nav-config-fixture-subsection-destination"]`,
  ), "flyouts render permitted subsection destinations");
  await page.click(`${trustFlyout} [data-testid="nav-config-fixture-root"]`);
  await page.waitForFunction(() =>
    document.querySelector('[data-testid="fixture-location"]')?.textContent === "/fixture-configuration");
  await waitForAbsent(page, trustFlyout);
  await page.click(trustRail);
  await page.waitForSelector(trustFlyout);
  await page.click(`${trustFlyout} [data-testid="nav-config-fixture-root"]`);
  await waitForAbsent(page, trustFlyout);

  // Collapsed rail search button expands the sidebar and focuses the search input.
  const railSearchButton = '[data-testid="button-configuration-search-rail"]';
  await page.waitForSelector(railSearchButton);
  await page.click(railSearchButton);
  await waitForSidebarWidth(page, 256);
  await page.waitForSelector(searchInput);
  assert.equal(
    await page.evaluate(selector => document.activeElement === document.querySelector(selector), searchInput),
    true,
    "clicking the collapsed rail search button expands the sidebar and focuses the search input",
  );
  await page.click(desktopToggle);
  await waitForSidebarWidth(page, 56);

  // Collapsed preference survives navigation and a full remount/refresh.
  await navigate(page, "/config/auth-settings");
  assert.equal(await page.$eval(desktopToggle, node => node.getAttribute("aria-expanded")), "false",
    "whole-menu state survives navigation");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(desktopToggle);
  assert.equal(await page.evaluate(() => scrollY), 0, "collapsed reload starts without document scrolling");
  await assertViewportControl();
  assert.equal(await page.$eval(desktopToggle, node => node.getAttribute("aria-expanded")), "false",
    "whole-menu state survives remount and refresh");

  // Dark-mode captures cover the rail, flyout and expanded menu.
  await setDarkMode(page, true);
  await page.screenshot({
    path: path.join(screenshotDirectory, "config-navigation-dark-collapsed.png"),
  });
  await page.click(systemRail);
  await page.waitForSelector(systemFlyout);
  await page.screenshot({
    path: path.join(screenshotDirectory, "config-navigation-dark-flyout.png"),
  });
  await page.keyboard.press("Escape");
  await waitForAbsent(page, systemFlyout);

  // The rail bottom control restores the expanded sidebar.
  await page.click(desktopToggle);
  assert.equal(await page.$eval(desktopToggle, node => node.getAttribute("aria-expanded")), "true");
  await waitForSidebarWidth(page, 256);
  await assertBottomControl("Collapse configuration menu", "true");
  assert.equal(Math.round((await box(page, 'aside[aria-label="Configuration menu"]')).width), 256);
  await page.screenshot({
    path: path.join(screenshotDirectory, "config-navigation-dark-expanded.png"),
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector('aside[aria-label="Configuration menu"]');
  assert.equal(await page.$eval(desktopToggle, node => node.getAttribute("aria-expanded")), "true");
  assert.equal(await page.evaluate(() => scrollY), 0, "expanded reload starts without document scrolling");
  await assertViewportControl();

  // Only the navigation region scrolls; its bottom control remains fixed and usable.
  await page.setViewport({ width: 1280, height: 420, deviceScaleFactor: 1 });
  const navScroll = '[data-testid="configuration-nav-scroll"]';
  await page.waitForSelector(navScroll);
  await assertViewportControl();
  assert.equal(await page.$eval(navScroll, node => node.scrollHeight > node.clientHeight), true,
    "a long configuration menu has an independently scrollable navigation region");
  const toggleBefore = await box(page, desktopToggle);
  const searchBefore = await box(page, searchInput);
  await page.$eval(navScroll, node => {
    node.scrollTop = node.scrollHeight;
  });
  const toggleAfter = await box(page, desktopToggle);
  const searchAfter = await box(page, searchInput);
  assert.equal(Math.round(searchAfter.top), Math.round(searchBefore.top),
    "scrolling links does not move the pinned search input");
  assert.equal(Math.round(toggleAfter.top), Math.round(toggleBefore.top),
    "scrolling links does not move the bottom toggle");
  assert.ok(toggleAfter.bottom <= 420 && toggleAfter.top >= 0,
    "the bottom toggle remains inside the viewport");
  assert.ok(toggleAfter.top >= (await box(page, navScroll)).bottom,
    "the expanded navigation scrolls above the bottom control");

  // A growing header (for example, the masquerade banner) must not push the
  // footer offscreen. Then exercise partial/full header scroll in both states.
  await page.$eval("#site-header", header => { header.style.paddingTop = "52px"; });
  await assertViewportControl();
  // HelpDisplay arrives asynchronously between the header and site content.
  // Its insertion changes the layout's position, not its dimensions.
  await page.evaluate(() => new Promise(resolve => setTimeout(() => {
    const help = document.createElement("section");
    help.id = "fixture-delayed-help";
    help.textContent = "Delayed contextual help";
    help.style.height = "48px";
    document.getElementById("root").before(help);
    resolve();
  }, 50)));
  await assertViewportControl();
  await page.$eval("#fixture-delayed-help", help => { help.style.height = "72px"; });
  await assertViewportControl();
  await page.click(desktopToggle);
  await waitForSidebarWidth(page, 56);
  await assertViewportControl();
  await page.$eval("#fixture-delayed-help", help => help.remove());
  await assertViewportControl();
  await page.click(desktopToggle);
  await waitForSidebarWidth(page, 256);
  await assertViewportControl();
  await page.evaluate(() => { document.querySelector("main").style.minHeight = "200vh"; });
  for (const scrollTop of [35, 240]) {
    await page.evaluate(y => window.scrollTo(0, y), scrollTop);
    await assertViewportControl();
    await page.click(desktopToggle);
    await waitForSidebarWidth(page, 56);
    await assertViewportControl();
    await page.click(desktopToggle);
    await waitForSidebarWidth(page, 256);
    await assertViewportControl();
  }
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.querySelector("main").style.minHeight = "";
    document.getElementById("site-header").style.paddingTop = "";
  });
  await assertViewportControl();

  // Preserve collapsed desktop preference before crossing the mobile breakpoint.
  await page.click(desktopToggle);
  assert.equal(await page.$eval(desktopToggle, node => node.getAttribute("aria-expanded")), "false");

  // A 640-CSS-pixel viewport represents a desktop viewport at 200% zoom.
  await navigate(page, "/fixture-configuration/detail-fixture");
  await page.setViewport({ width: 640, height: 760, deviceScaleFactor: 2 });
  await page.waitForSelector('[data-testid="button-configuration-menu-mobile"]');
  assert.equal(await page.$eval('aside[aria-label="Configuration menu"]', element =>
    getComputedStyle(element).display), "none");
  const mobileToggle = '[data-testid="button-configuration-menu-mobile"]';
  await page.focus(mobileToggle);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() =>
    getComputedStyle(document.querySelector('aside[aria-label="Configuration menu"]')).display !== "none");
  assert.deepEqual(await page.$eval(sidebarSelector, aside => ({
    firstControlLabel: [...aside.querySelectorAll("button, a")]
      .find(element => element.getClientRects().length)?.getAttribute("aria-label"),
    homeLinks: aside.querySelectorAll('a[href="/config"]').length,
    headerText: aside.querySelector("div")?.textContent?.trim(),
    desktopToggleVisible: !!aside.querySelector('[data-testid="button-configuration-menu-desktop"]')?.getClientRects().length,
  })), { firstControlLabel: "Close configuration menu", homeLinks: 0, headerText: "", desktopToggleVisible: false },
  "the mobile drawer begins with its close control, not a redundant heading or desktop toggle");
  const mobileSidebar = await box(page, 'aside[aria-label="Configuration menu"]');
  assert.equal(mobileSidebar.top, 0, "mobile drawer still starts at the viewport top");
  assert.equal(mobileSidebar.bottom, 760, "mobile drawer still uses the full viewport height");
  assert.ok(mobileSidebar.left >= 0 && mobileSidebar.right <= 640,
    "mobile configuration menu stays inside the viewport");
  assert.equal(await page.$eval('aside[aria-label="Configuration menu"]', element =>
    element.scrollWidth <= element.clientWidth), true,
    "mobile menu has no horizontal overflow");
  await page.waitForSelector('[data-testid="nav-config-fixture-long-label"]');
  const mobileTrustItem = await box(page, '[data-testid="nav-config-fixture-long-label"]');
  assert.ok(mobileTrustItem.right <= mobileSidebar.right
    && mobileTrustItem.scrollWidth <= mobileTrustItem.clientWidth,
    "long Trust labels wrap inside the 200%-equivalent mobile menu");
  assert.ok(await page.$('[data-testid="nav-config-fixture"]'),
    "mobile drawer remains the expanded navigation regardless of desktop preference");
  assert.equal(
    await page.evaluate(() => localStorage.getItem("configuration-menu-open")),
    "false",
    "opening the mobile drawer does not overwrite the collapsed desktop preference",
  );
  await page.waitForSelector(searchInput);
  await page.type(searchInput, "Gender");
  await page.waitForSelector('[data-testid="nav-config-options-gender"]');
  assert.equal(await page.$('[data-testid="nav-config-fixture"]'), null,
    "mobile drawer search filters non-matching sections");
  await page.click(searchClear);
  await page.waitForSelector('[data-testid="nav-config-fixture"]');

  await page.screenshot({
    path: path.join(screenshotDirectory, "config-navigation-mobile-200-percent.png"),
    fullPage: true,
  });
  await page.focus(`${sidebarSelector} button[aria-label="Close configuration menu"]`);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() =>
    getComputedStyle(document.querySelector('aside[aria-label="Configuration menu"]')).display === "none");
  await page.setViewport({ width: 1280, height: 760, deviceScaleFactor: 1 });
  await page.waitForSelector(desktopToggle);
  await waitForSidebarWidth(page, 56);
  assert.equal(Math.round((await box(page, 'aside[aria-label="Configuration menu"]')).width), 56,
    "returning to desktop restores its collapsed preference");

  assert.deepEqual(failures, [], "No browser exceptions, console errors, or unexpected networking");
  console.log("PASS config navigation: rail, flyouts, persistence, filtering, scrolling, mobile");
  console.log(`Screenshots retained: ${screenshotDirectory}`);
  await page.close();
} catch (error) {
  console.error("FAIL config navigation browser coverage");
  console.error(error);
  console.error("Browser failures:", failures);
  if (diagnosticPage && !diagnosticPage.isClosed()) {
    console.error("Visible fixture state:", await diagnosticPage.evaluate(() => document.body.innerText).catch(() => "unavailable"));
    await diagnosticPage.screenshot({ path: path.join(screenshotDirectory, "failure.png") }).catch(() => {});
  }
  process.exitCode = 1;
} finally {
  if (pendingCatalogRequest && !pendingCatalogRequest.isInterceptResolutionHandled()) {
    await pendingCatalogRequest.abort().catch(() => {});
  }
  await browser?.close();
  await server.close();
}