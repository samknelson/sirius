import {
  init_components,
  isComponentEnabled
} from "./chunk-MDAB2VDS.js";
import {
  PluginRegistry,
  init_registry
} from "./chunk-ZCCRDS4B.js";
import {
  buildContext,
  checkAccessInline,
  init_access_policy_evaluator
} from "./chunk-AEREPK3C.js";
import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  init_kinds,
  registerPluginKind
} from "./chunk-BZPZVCX3.js";

// server/plugins/menu/index.ts
init_kinds();

// server/plugins/menu/registry.ts
init_registry();
var menuPluginRegistry = new PluginRegistry({
  kind: "menu",
  getMetadata: (plugin) => plugin.metadata,
  toManifestEntry: (plugin) => ({
    id: plugin.metadata.id,
    name: plugin.metadata.name,
    description: plugin.metadata.description
  })
});
function registerMenuPlugin(plugin) {
  menuPluginRegistry.register(plugin);
}

// shared/menu-types.ts
var SITE_MENU_PLUGIN_VARIABLE = "site_menu_plugin";
var DEFAULT_MENU_PLUGIN_ID = "default";

// server/plugins/menu/resolve.ts
init_access_policy_evaluator();
init_components();
init_storage();
function hasPermissionCached(ctx, key) {
  let cached = ctx.permissionCache.get(key);
  if (!cached) {
    cached = storage.users.getUserPermissions(ctx.userId).then((perms) => perms.some((p) => p.key === key));
    ctx.permissionCache.set(key, cached);
  }
  return cached;
}
function checkPolicyCached(ctx, policyId) {
  let cached = ctx.policyCache.get(policyId);
  if (!cached) {
    cached = checkAccessInline(ctx.req, policyId).then((r) => r.granted);
    ctx.policyCache.set(policyId, cached);
  }
  return cached;
}
async function evaluateGate(gate, ctx) {
  if ("permission" in gate) return hasPermissionCached(ctx, gate.permission);
  if ("policy" in gate) return checkPolicyCached(ctx, gate.policy);
  if ("component" in gate) return isComponentEnabled(gate.component);
  if ("workerLinked" in gate) return ctx.workerId !== null;
  if ("not" in gate) return !await evaluateGate(gate.not, ctx);
  if ("allOf" in gate) {
    for (const g of gate.allOf) {
      if (!await evaluateGate(g, ctx)) return false;
    }
    return true;
  }
  if ("anyOf" in gate) {
    for (const g of gate.anyOf) {
      if (await evaluateGate(g, ctx)) return true;
    }
    return false;
  }
  return false;
}
async function getMyEmployers(email) {
  if (!email) return [];
  const contact = await storage.contacts?.getContactByEmail?.(email);
  if (!contact) return [];
  const links = await storage.employerContacts.listByContactId(contact.id);
  const employerIds = Array.from(new Set(links.map((l) => l.employerId)));
  const employers = await Promise.all(employerIds.map((id) => storage.employers.getEmployer(id)));
  return employers.filter((e) => !!e && e.isActive).map((e) => ({ id: e.id, name: e.name }));
}
function expandMyEmployers(def, employers) {
  if (employers.length === 0) return null;
  if (employers.length === 1) {
    return {
      id: def.id,
      label: "My Employer",
      icon: def.icon,
      href: `/employers/${employers[0].id}`,
      active: { type: "exact", value: `/employers/${employers[0].id}` },
      testId: def.testId
    };
  }
  return {
    id: def.id,
    label: "My Employers",
    icon: def.icon,
    testId: def.testId,
    children: employers.map((e) => ({
      id: `${def.id}-${e.id}`,
      label: e.name,
      icon: "Building2",
      href: `/employers/${e.id}`,
      active: { type: "exact", value: `/employers/${e.id}` },
      testId: `menu-my-employer-${e.id}`
    }))
  };
}
async function resolveItems(defs, ctx, employers) {
  const out = [];
  for (const def of defs) {
    if (def.gate && !await evaluateGate(def.gate, ctx)) continue;
    if (def.special === "myEmployers") {
      const expanded = expandMyEmployers(def, employers);
      if (expanded) out.push(expanded);
      continue;
    }
    let children;
    if (def.children && def.children.length > 0) {
      children = await resolveItems(def.children, ctx, employers);
      if (children.length === 0) continue;
    }
    let href = def.href;
    if (href && href.includes(":workerId")) {
      if (!ctx.workerId) continue;
      href = href.replace(":workerId", ctx.workerId);
    }
    let active = def.active;
    if (active && active.value.includes(":workerId") && ctx.workerId) {
      active = { ...active, value: active.value.replace(":workerId", ctx.workerId) };
    }
    out.push({
      id: def.id,
      label: def.label,
      labelTerm: def.labelTerm,
      icon: def.icon,
      href,
      active,
      testId: def.testId,
      separatorBefore: def.separatorBefore,
      children
    });
  }
  return out;
}
async function resolveMenuForRequest(req, overridePluginId) {
  const context = await buildContext(req);
  if (!context.user) {
    return { plugin: DEFAULT_MENU_PLUGIN_ID, items: [] };
  }
  let pluginId = DEFAULT_MENU_PLUGIN_ID;
  if (overridePluginId && menuPluginRegistry.has(overridePluginId)) {
    pluginId = overridePluginId;
  } else {
    try {
      const variable = await storage.variables.getByName(SITE_MENU_PLUGIN_VARIABLE);
      if (variable?.value) {
        const raw = typeof variable.value === "string" ? variable.value : String(variable.value);
        const candidate = raw.replace(/^"|"$/g, "");
        if (menuPluginRegistry.has(candidate)) {
          pluginId = candidate;
        }
      }
    } catch {
    }
  }
  const plugin = menuPluginRegistry.get(pluginId) ?? menuPluginRegistry.get(DEFAULT_MENU_PLUGIN_ID);
  if (!plugin) {
    return { plugin: pluginId, items: [] };
  }
  let workerId = null;
  if (context.user.email) {
    const worker = await storage.workers.getWorkerByContactEmail(context.user.email);
    if (worker) workerId = worker.id;
  }
  const tree = plugin.buildTree();
  const needsEmployers = (defs) => defs.some((d) => d.special === "myEmployers" || (d.children ? needsEmployers(d.children) : false));
  const employers = needsEmployers(tree) ? await getMyEmployers(context.user.email) : [];
  const ctx = {
    req,
    userId: context.user.id,
    workerId,
    permissionCache: /* @__PURE__ */ new Map(),
    policyCache: /* @__PURE__ */ new Map()
  };
  const items = await resolveItems(tree, ctx, employers);
  return { plugin: plugin.metadata.id, items };
}

// server/plugins/menu/plugins/default.ts
function buildDefaultMenuTree() {
  return [
    {
      id: "home",
      label: "Home",
      icon: "Home",
      href: "/",
      testId: "nav-home"
    },
    {
      id: "my-worker",
      label: "My Worker",
      icon: "User",
      href: "/workers/:workerId",
      testId: "nav-my-worker",
      gate: { allOf: [{ permission: "worker" }, { workerLinked: true }] }
    },
    {
      id: "my-qr-code",
      label: "My QR Code",
      icon: "QrCode",
      href: "/my-qr-code",
      testId: "nav-my-qr-code",
      gate: { workerLinked: true }
    },
    {
      id: "my-employers",
      label: "My Employer",
      icon: "Building2",
      testId: "nav-my-employer",
      special: "myEmployers"
    },
    {
      id: "employer-dispatch",
      label: "Dispatch Jobs",
      icon: "Briefcase",
      href: "/dispatch/jobs",
      active: { type: "prefix", value: "/dispatch" },
      testId: "nav-employer-dispatch",
      gate: {
        allOf: [
          { permission: "employer.dispatch" },
          { component: "dispatch" },
          { not: { policy: "staff" } }
        ]
      }
    },
    {
      id: "my-dispatches",
      label: "My Dispatches",
      icon: "Briefcase",
      href: "/workers/:workerId/dispatch/list",
      active: { type: "includes", value: "/dispatch" },
      testId: "nav-my-dispatches",
      gate: {
        allOf: [
          { permission: "worker" },
          { component: "dispatch" },
          { workerLinked: true },
          { not: { policy: "staff" } }
        ]
      }
    },
    {
      id: "workers",
      label: "Workers",
      icon: "Users",
      testId: "nav-workers",
      gate: {
        anyOf: [{ policy: "worker.list" }, { policy: "bulk.edit" }, { policy: "staff" }]
      },
      children: [
        {
          id: "workers-list",
          label: "List",
          icon: "List",
          href: "/workers",
          testId: "menu-workers-list"
        },
        {
          id: "cardcheck-definitions",
          label: "Cardchecks",
          icon: "ClipboardCheck",
          href: "/cardcheck-definitions",
          active: { type: "prefix", value: "/cardcheck" },
          testId: "menu-cardcheck-definitions",
          gate: { allOf: [{ policy: "staff" }, { component: "cardcheck" }] }
        },
        {
          id: "bargaining-units",
          label: "Bargaining Units",
          icon: "Users",
          href: "/bargaining-units",
          active: { type: "prefix", value: "/bargaining-units" },
          testId: "menu-bargaining-units",
          gate: { allOf: [{ policy: "staff" }, { component: "bargainingunits" }] }
        },
        {
          id: "stewards",
          labelTerm: { key: "steward", plural: true },
          icon: "Shield",
          href: "/stewards",
          testId: "menu-stewards",
          gate: { allOf: [{ policy: "staff" }, { component: "worker.steward" }] }
        },
        {
          id: "class-size-grievances",
          label: "Class Size Grievances",
          icon: "FileWarning",
          href: "/sitespecific/btu/csgs",
          active: { type: "prefix", value: "/sitespecific/btu/csg" },
          testId: "menu-class-size-grievances",
          gate: { allOf: [{ policy: "staff" }, { component: "sitespecific.btu" }] }
        },
        {
          id: "btu-worker-import",
          label: "Worker Import",
          icon: "Upload",
          href: "/sitespecific/btu/worker-import",
          active: { type: "prefix", value: "/sitespecific/btu/worker-import" },
          testId: "menu-btu-worker-import",
          gate: {
            anyOf: [
              { allOf: [{ policy: "staff" }, { component: "sitespecific.hta" }] },
              { allOf: [{ component: "sitespecific.btu" }, { permission: "admin" }] }
            ]
          }
        },
        {
          id: "btu-dues-allocation",
          label: "Dues Allocation",
          icon: "Droplets",
          href: "/sitespecific/btu/dues-allocation",
          active: { type: "prefix", value: "/sitespecific/btu/dues-allocation" },
          testId: "menu-btu-dues-allocation",
          gate: {
            anyOf: [
              { allOf: [{ policy: "staff" }, { component: "sitespecific.hta" }] },
              { allOf: [{ component: "sitespecific.btu" }, { permission: "admin" }] }
            ]
          }
        },
        {
          id: "btu-cardcheck-import",
          label: "Card Check Import",
          icon: "FileCheck",
          href: "/sitespecific/btu/cardcheck-import",
          active: { type: "prefix", value: "/sitespecific/btu/cardcheck-import" },
          testId: "menu-btu-cardcheck-import",
          gate: { allOf: [{ component: "sitespecific.btu" }, { permission: "admin" }] }
        },
        {
          id: "btu-sig-import",
          label: "Signature Import",
          icon: "FileCheck",
          href: "/sitespecific/btu/cardcheck-sig-import",
          active: { type: "prefix", value: "/sitespecific/btu/cardcheck-sig-import" },
          testId: "menu-btu-sig-import",
          gate: { allOf: [{ component: "sitespecific.btu" }, { permission: "admin" }] }
        },
        {
          id: "btu-scrape-import",
          label: "Scraper Import",
          icon: "FileCheck",
          href: "/sitespecific/btu/cardcheck-scrape-import",
          active: { type: "prefix", value: "/sitespecific/btu/cardcheck-scrape-import" },
          testId: "menu-btu-scrape-import",
          gate: { allOf: [{ component: "sitespecific.btu" }, { permission: "admin" }] }
        },
        {
          id: "btu-building-rep-import",
          label: "Building Rep Import",
          icon: "Users",
          href: "/sitespecific/btu/building-rep-import",
          active: { type: "prefix", value: "/sitespecific/btu/building-rep-import" },
          testId: "menu-btu-building-rep-import",
          gate: { allOf: [{ component: "sitespecific.btu" }, { permission: "admin" }] }
        }
      ]
    },
    {
      id: "employers",
      label: "Employers",
      icon: "Building2",
      testId: "nav-employers",
      gate: { policy: "staff" },
      children: [
        {
          id: "employers-list-btu",
          label: "Organizing Employer List",
          icon: "Building2",
          href: "/employers/organizing",
          active: { type: "prefix", value: "/employers" },
          testId: "menu-employers-list",
          gate: { component: "sitespecific.btu" }
        },
        {
          id: "employers-list",
          label: "Employers",
          icon: "Building2",
          href: "/employers",
          active: { type: "prefix", value: "/employers" },
          testId: "menu-employers-list",
          gate: { not: { component: "sitespecific.btu" } }
        },
        {
          id: "companies",
          label: "Companies",
          icon: "Building2",
          href: "/companies",
          active: { type: "prefix", value: "/companies" },
          testId: "menu-companies",
          gate: { component: "employer.company" }
        },
        {
          id: "employer-contacts",
          label: "Employer Contacts",
          icon: "Users",
          href: "/employer-contacts/all",
          active: { type: "prefix", value: "/employer-contacts" },
          testId: "menu-employer-contacts-all"
        },
        {
          id: "monthly-uploads",
          label: "Monthly Uploads",
          icon: "Calendar",
          href: "/employers/monthly-uploads",
          testId: "menu-monthly-uploads"
        },
        {
          id: "employer-map",
          label: "Employer Map",
          icon: "Map",
          href: "/sitespecific/btu/employer-map",
          testId: "menu-employer-map",
          gate: { component: "sitespecific.btu" }
        },
        {
          id: "dispatch-jobs",
          label: "Dispatch Jobs",
          icon: "Briefcase",
          href: "/dispatch/jobs",
          active: { type: "prefix", value: "/dispatch/jobs" },
          testId: "menu-dispatch-jobs",
          gate: { component: "dispatch" }
        },
        {
          id: "dispatch-job-groups",
          label: "Job Groups",
          icon: "Layers",
          href: "/dispatch/job_groups",
          active: { type: "prefix", value: "/dispatch/job_group" },
          testId: "menu-dispatch-job-groups",
          gate: { component: "dispatch.job_group" }
        },
        {
          id: "facilities",
          label: "Facilities",
          icon: "Building2",
          href: "/facilities",
          active: { type: "prefix", value: "/facilities" },
          testId: "menu-facilities",
          gate: { component: "facility" }
        },
        {
          id: "employers-organizing",
          label: "Organizing",
          icon: "ClipboardCheck",
          href: "/employers/organizing",
          testId: "menu-employers-organizing",
          gate: {
            allOf: [
              { component: "cardcheck" },
              { permission: "staff" },
              { not: { component: "sitespecific.btu" } }
            ]
          }
        }
      ]
    },
    {
      id: "edls",
      label: "EDLS",
      icon: "FileSpreadsheet",
      active: { type: "prefix", value: "/edls" },
      testId: "nav-edls",
      gate: {
        allOf: [
          { component: "edls" },
          { anyOf: [{ policy: "staff" }, { policy: "edls.any" }] }
        ]
      },
      children: buildEdlsMenuItems()
    },
    {
      id: "trust",
      label: "Trust",
      icon: "Shield",
      testId: "nav-trust",
      gate: {
        anyOf: [
          { allOf: [{ component: "trust.providers" }, { permission: "staff" }] },
          { allOf: [{ permission: "admin" }, { component: "trust.benefits.scan" }] },
          { allOf: [{ component: "trust.providers.edi" }, { permission: "admin" }] }
        ]
      },
      children: [
        {
          id: "trust-providers",
          label: "Providers",
          icon: "Shield",
          href: "/trust/providers",
          active: { type: "prefix", value: "/trust/provider" },
          testId: "menu-trust-providers",
          gate: { allOf: [{ component: "trust.providers" }, { permission: "staff" }] }
        },
        {
          id: "trust-provider-edi",
          label: "Provider EDI",
          icon: "FileOutput",
          href: "/trust/provider-edi",
          active: { type: "prefix", value: "/trust/provider-edi" },
          testId: "menu-trust-provider-edi",
          gate: { allOf: [{ component: "trust.providers.edi" }, { permission: "admin" }] }
        },
        {
          id: "benefit-scan",
          label: "Benefit Scan",
          icon: "ScanLine",
          href: "/admin/wmb-scan-queue",
          testId: "menu-benefit-scan",
          gate: { allOf: [{ permission: "admin" }, { component: "trust.benefits.scan" }] }
        }
      ]
    },
    {
      id: "events",
      label: "Events",
      icon: "Calendar",
      href: "/events",
      active: { type: "prefix", value: "/events" },
      testId: "nav-events",
      gate: { allOf: [{ component: "event" }, { permission: "admin" }] }
    },
    {
      id: "bulk-messages",
      label: "Bulk Messages",
      icon: "Megaphone",
      href: "/bulk/list",
      active: { type: "prefix", value: "/bulk" },
      testId: "nav-bulk-messages",
      gate: { policy: "bulk.edit" }
    },
    {
      id: "ledger-accounts",
      label: "Accounts",
      icon: "BookOpen",
      href: "/ledger/accounts",
      active: { type: "prefix", value: "/ledger/accounts" },
      testId: "nav-ledger-accounts",
      gate: { policy: "staff" }
    },
    {
      id: "grievances",
      label: "Grievances",
      icon: "FileText",
      href: "/grievances",
      active: { type: "prefix", value: "/grievance" },
      testId: "nav-grievances-top",
      gate: { allOf: [{ component: "grievance" }, { policy: "staff" }] }
    },
    buildUsersMenuItem(),
    {
      id: "reports",
      label: "Reports",
      icon: "FileText",
      active: { type: "prefix", value: "/reports" },
      testId: "nav-reports",
      gate: { anyOf: [{ permission: "admin" }, { permission: "staff" }, { policy: "edls.reader" }] },
      children: [
        {
          id: "reports-all",
          label: "All Reports",
          icon: "FileText",
          href: "/reports",
          testId: "menu-reports-all",
          gate: { anyOf: [{ permission: "admin" }, { policy: "edls.reader" }] }
        },
        {
          id: "cardcheck-report",
          label: "Card Check Report",
          icon: "FileCheck",
          href: "/reports/cardchecks",
          testId: "menu-cardcheck-report",
          gate: { allOf: [{ component: "cardcheck" }, { permission: "staff" }] }
        },
        {
          id: "employer-compliance",
          label: "Employer Compliance",
          icon: "FileCheck",
          href: "/employers/compliance",
          testId: "menu-employer-compliance",
          gate: { allOf: [{ permission: "staff" }, { component: "ledger" }] }
        },
        {
          id: "contact-export",
          label: "Contact Export",
          icon: "FileSpreadsheet",
          href: "/reports/contact-export",
          testId: "menu-contact-export",
          gate: { permission: "staff" }
        },
        {
          id: "political-profiles",
          label: "Political Profiles",
          icon: "Landmark",
          href: "/reports/political-profiles",
          testId: "menu-political-profiles",
          gate: { allOf: [{ permission: "staff" }, { component: "sitespecific.btu.political" }] }
        }
      ]
    },
    buildConfigMenuItem()
  ];
}
function buildEdlsMenuItems() {
  return [
    {
      id: "edls-sheets",
      label: "Sheets",
      icon: "FileSpreadsheet",
      href: "/edls/sheets",
      testId: "menu-edls-sheets",
      gate: { policy: "edls.any" },
      children: [
        {
          id: "edls-sheets-list",
          label: "Sheets",
          icon: "FileSpreadsheet",
          href: "/edls/sheets",
          testId: "menu-edls-sheets-list",
          gate: { policy: "edls.any" }
        },
        {
          id: "edls-assignments",
          label: "Assignments",
          icon: "List",
          href: "/edls/assignments",
          testId: "menu-edls-assignments",
          gate: { allOf: [{ component: "edls" }, { policy: "edls.coordinator" }] }
        }
      ]
    },
    {
      id: "edls-workers",
      label: "Workers",
      icon: "Users",
      href: "/edls/workers",
      testId: "menu-edls-workers",
      gate: { policy: "edls.any" }
    },
    {
      id: "edls-reports",
      label: "Reports",
      icon: "FileText",
      href: "/reports/edls",
      testId: "menu-edls-reports",
      gate: { policy: "edls.reader" }
    },
    {
      id: "edls-tos",
      label: "Absences",
      icon: "Stethoscope",
      href: "/edls/tos",
      testId: "menu-edls-tos",
      gate: { allOf: [{ component: "worker.tos" }, { policy: "edls.any" }] }
    },
    {
      id: "edls-freeman-crewleads",
      label: "Crew Leads",
      icon: "UserCog",
      href: "/edls/freeman/crewleads",
      testId: "menu-edls-freeman-crewleads",
      gate: { allOf: [{ component: "sitespecific.freeman" }, { policy: "edls.any" }] }
    }
  ];
}
function buildUsersMenuItem() {
  return {
    id: "users",
    label: "Users",
    icon: "UserCog",
    active: { type: "prefix", value: "/admin/users" },
    testId: "nav-users",
    gate: { permission: "admin" },
    children: [
      {
        id: "users-list",
        label: "Users",
        icon: "Users",
        href: "/admin/users/list",
        testId: "menu-users-list"
      },
      {
        id: "users-roles",
        label: "Roles",
        icon: "Shield",
        href: "/admin/users/roles",
        testId: "menu-users-roles"
      },
      {
        id: "users-permissions",
        label: "Permissions",
        icon: "Key",
        href: "/admin/users/permissions",
        testId: "menu-users-permissions"
      },
      {
        id: "users-policies",
        label: "Policies",
        icon: "FileText",
        href: "/admin/users/policies",
        testId: "menu-users-policies"
      },
      {
        id: "users-masquerade",
        label: "Masquerade",
        icon: "UserCog",
        href: "/admin/users/masquerade",
        separatorBefore: true,
        testId: "menu-users-masquerade"
      },
      {
        id: "users-sessions",
        label: "Sessions",
        icon: "Clock",
        href: "/config/users/sessions",
        testId: "menu-users-sessions"
      },
      {
        id: "users-flood-events",
        label: "Flood Events",
        icon: "Droplets",
        href: "/admin/users/flood-events",
        testId: "menu-users-flood-events"
      }
    ]
  };
}
function buildConfigMenuItem() {
  return {
    id: "config",
    label: "Configuration",
    icon: "Settings",
    href: "/config",
    active: { type: "prefix", value: "/config" },
    testId: "nav-config",
    gate: { permission: "admin" }
  };
}
registerMenuPlugin({
  metadata: {
    id: "default",
    name: "Default",
    description: "The standard Sirius main navigation: Workers, Employers, EDLS, Trust, Reports, Users, and Configuration."
  },
  buildTree: buildDefaultMenuTree
});

// server/plugins/menu/plugins/edls.ts
function buildEdlsMenuTree() {
  const defaults = buildDefaultMenuTree();
  const pick = (id) => defaults.find((item) => item.id === id);
  const items = [];
  const home = pick("home");
  if (home) items.push(home);
  for (const id of ["my-worker", "my-employers", "employer-dispatch", "my-dispatches"]) {
    const item = pick(id);
    if (item) items.push(item);
  }
  for (const edlsItem of buildEdlsMenuItems()) {
    items.push({
      ...edlsItem,
      testId: `nav-${edlsItem.id}`,
      gate: edlsItem.gate ? { allOf: [{ component: "edls" }, edlsItem.gate] } : { component: "edls" }
    });
  }
  items.push(buildUsersMenuItem());
  items.push(buildConfigMenuItem());
  return items;
}
registerMenuPlugin({
  metadata: {
    id: "edls",
    name: "EDLS",
    description: "EDLS-focused navigation: Sheets, Absences, and Crew Leads at top level, plus Workers, Users, and Configuration."
  },
  buildTree: buildEdlsMenuTree
});

// server/plugins/menu/index.ts
var kindRegistered = false;
function registerMenuPluginKind() {
  if (kindRegistered) return;
  kindRegistered = true;
  registerPluginKind({
    kind: "menu",
    registry: menuPluginRegistry,
    label: "Menus",
    description: "Main-navigation menu layouts selectable in Site Configuration.",
    requiredPolicy: "admin"
  });
}
function initializeMenuPluginSystem() {
  registerMenuPluginKind();
}
function registerMenuRoutes(app, requireAuth) {
  app.get("/api/menu", requireAuth, async (req, res) => {
    try {
      let overridePluginId;
      const requested = req.query.plugin;
      if (typeof requested === "string" && requested.length > 0) {
        const { checkAccessInline: checkAccessInline2 } = await import("./access-policy-evaluator-TKCTWLRS.js");
        const access = await checkAccessInline2(req, "admin");
        if (!access.granted) {
          return res.status(403).json({ message: "Admin access required to preview a menu layout" });
        }
        if (!menuPluginRegistry.has(requested)) {
          return res.status(404).json({ message: `Unknown menu plugin: ${requested}` });
        }
        overridePluginId = requested;
      }
      const menu = await resolveMenuForRequest(req, overridePluginId);
      res.json(menu);
    } catch (error) {
      console.error("Failed to resolve menu:", error);
      res.status(500).json({ message: "Failed to resolve menu" });
    }
  });
}

export {
  menuPluginRegistry,
  registerMenuPlugin,
  resolveMenuForRequest,
  registerMenuPluginKind,
  initializeMenuPluginSystem,
  registerMenuRoutes
};
