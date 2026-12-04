import {
  init_contact,
  loadContactEntity
} from "./chunk-FPFN6DY3.js";
import {
  WORKER_DEFAULT_LEAF,
  init_edls_worker_assignment,
  init_sitespecific_t631_interview,
  init_worker,
  loadWorkerEntity,
  renderWorkerAssignmentSms
} from "./chunk-HPZVPUKN.js";
import {
  init_context_roots
} from "./chunk-SJYM5MQC.js";
import {
  init_grievance
} from "./chunk-3O6TVWKQ.js";
import {
  init_types,
  memo,
  tokenEntityOf
} from "./chunk-PN5JONX5.js";
import {
  init_preview_entities,
  validateTokenPreviewEntities
} from "./chunk-SZUHUHJ6.js";
import {
  absoluteBaseUrl,
  init_base_url
} from "./chunk-FMPDHK2B.js";
import {
  init_preview_roots
} from "./chunk-XOK2DDUB.js";
import {
  init_contexts
} from "./chunk-CZQ5A6RK.js";
import {
  ENTITY_PATH_FIELD,
  ENTITY_PATH_SEGMENT,
  ENTITY_URL_SEGMENT,
  buildTokenFieldIndex,
  entityDeclaresLocation,
  entityLocations,
  init_entity_location,
  init_evaluate,
  init_root_coverage,
  init_row_key,
  resolveEntityPath,
  resolveRowKey,
  sampleEntityPath,
  tabChoicesForKind,
  validateTokenEntityLocations
} from "./chunk-A2X7LUAR.js";
import {
  DEFAULT_SAMPLE_SET_ID,
  init_sample_sets,
  validateTokenSampleSets
} from "./chunk-6V6GCQTT.js";
import {
  MAX_CHAIN_DEPTH,
  init_tokens,
  normalizeFieldName
} from "./chunk-YZ7A4MSR.js";
import {
  init_registry,
  onTokenPluginRegistered,
  registerTokenPlugin,
  tokenPluginRegistry,
  tokenRegistryVersion
} from "./chunk-HVS4O6WW.js";
import {
  WORKER_EXTRA_FIELDS,
  init_component_cache,
  init_tokens as init_tokens2,
  isComponentEnabledSync
} from "./chunk-ENP6X6TC.js";
import {
  init_kinds,
  registerPluginKind
} from "./chunk-BZPZVCX3.js";
import {
  createUnifiedOptionsStorage,
  init_unified_options,
  optionsMetadata
} from "./chunk-HN6H6RFX.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  contactPostal,
  contacts,
  dispatchJobFore,
  dispatchJobs,
  edlsSheets,
  employerContacts,
  employers,
  formatYmd,
  init_date,
  init_fore_schema,
  init_schema,
  init_schema10 as init_schema2,
  init_schema11 as init_schema3,
  trustProviderContacts,
  trustProviders,
  workerDispatchStatus,
  workers
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/tokens/relation-sweep.ts
import { getTableConfig } from "drizzle-orm/pg-core";
function createRelationSweep(spec) {
  const walkedOwners = /* @__PURE__ */ new Set();
  let generating = false;
  let listening = false;
  let targetsSignature = "";
  function generateForOwner(owner) {
    if (walkedOwners.has(owner.kind)) return [];
    walkedOwners.add(owner.kind);
    const generated = [];
    const byTarget = /* @__PURE__ */ new Map();
    for (const fk of getTableConfig(owner.table).foreignKeys) {
      const ref = fk.reference();
      if (ref.columns.length !== 1 || ref.foreignColumns.length !== 1) continue;
      const targetTable = ref.foreignColumns[0].table;
      const target = spec.targetFor(getTableConfig(targetTable).name, targetTable);
      if (!target) continue;
      const entry = byTarget.get(target.kind) ?? {
        target,
        columns: [],
        foreignColumn: ref.foreignColumns[0].name
      };
      entry.columns.push(ref.columns[0].name);
      byTarget.set(target.kind, entry);
    }
    generating = true;
    try {
      for (const { target, columns, foreignColumn } of byTarget.values()) {
        if (columns.length > 1) {
          logger.warn(
            `Token entity "${owner.kind}" references ${target.kind} through ${columns.length} columns (${columns.join(", ")}); no ${spec.label} segment generated \u2014 a segment named after its target cannot say which column is meant.`,
            { service: "tokens" }
          );
          continue;
        }
        const id = spec.register(owner, target, columns[0], foreignColumn);
        if (id) generated.push(id);
      }
    } finally {
      generating = false;
    }
    return generated;
  }
  function sweepAllOwners() {
    const generated = [];
    for (const plugin of tokenPluginRegistry.list()) {
      const owner = spec.ownerOf(plugin.metadata);
      if (owner) generated.push(...generateForOwner(owner));
    }
    return generated;
  }
  return function sweep3() {
    const generated = sweepAllOwners();
    targetsSignature = spec.targetsSignature?.() ?? "";
    if (!listening) {
      listening = true;
      onTokenPluginRegistered((plugin) => {
        if (generating) return;
        const signature = spec.targetsSignature?.() ?? "";
        if (signature !== targetsSignature) {
          targetsSignature = signature;
          walkedOwners.clear();
          const late2 = sweepAllOwners();
          if (late2.length) {
            logger.info(
              `Token ${spec.label} relations generated after a late target kind arrived`,
              { service: "tokens", plugins: late2 }
            );
          }
          return;
        }
        const owner = spec.ownerOf(plugin.metadata);
        if (!owner) return;
        const late = generateForOwner(owner);
        if (late.length) {
          logger.info(
            `Token ${spec.label} relations generated for late entity kind "${owner.kind}"`,
            { service: "tokens", plugins: late }
          );
        }
      });
    }
    return generated;
  };
}
var init_relation_sweep = __esm({
  "server/plugins/tokens/relation-sweep.ts"() {
    "use strict";
    init_logger();
    init_registry();
  }
});

// server/plugins/tokens/php-date.ts
function pad(n) {
  return n < 10 ? `0${n}` : String(n);
}
function formatPhpDate(date, format) {
  let out = "";
  for (let i = 0; i < format.length; i++) {
    const c = format[i];
    if (c === "\\") {
      if (i + 1 < format.length) {
        out += format[i + 1];
        i++;
      }
      continue;
    }
    switch (c) {
      case "d":
        out += pad(date.getDate());
        break;
      case "j":
        out += String(date.getDate());
        break;
      case "D":
        out += DAYS[date.getDay()].slice(0, 3);
        break;
      case "l":
        out += DAYS[date.getDay()];
        break;
      case "N":
        out += String(date.getDay() === 0 ? 7 : date.getDay());
        break;
      case "w":
        out += String(date.getDay());
        break;
      case "F":
        out += MONTHS[date.getMonth()];
        break;
      case "M":
        out += MONTHS[date.getMonth()].slice(0, 3);
        break;
      case "m":
        out += pad(date.getMonth() + 1);
        break;
      case "n":
        out += String(date.getMonth() + 1);
        break;
      case "t":
        out += String(new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate());
        break;
      case "Y":
        out += String(date.getFullYear());
        break;
      case "y":
        out += String(date.getFullYear()).slice(-2);
        break;
      case "a":
        out += date.getHours() < 12 ? "am" : "pm";
        break;
      case "A":
        out += date.getHours() < 12 ? "AM" : "PM";
        break;
      case "g":
        out += String(date.getHours() % 12 || 12);
        break;
      case "G":
        out += String(date.getHours());
        break;
      case "h":
        out += pad(date.getHours() % 12 || 12);
        break;
      case "H":
        out += pad(date.getHours());
        break;
      case "i":
        out += pad(date.getMinutes());
        break;
      case "s":
        out += pad(date.getSeconds());
        break;
      case "U":
        out += String(Math.floor(date.getTime() / 1e3));
        break;
      default:
        out += c;
    }
  }
  return out;
}
function fmtDateShort(v) {
  if (v == null || v === "") return "";
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) return "";
  return formatPhpDate(d, "M j, Y");
}
var DAYS, MONTHS;
var init_php_date = __esm({
  "server/plugins/tokens/php-date.ts"() {
    "use strict";
    DAYS = [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday"
    ];
    MONTHS = [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December"
    ];
  }
});

// server/plugins/tokens/plugins/field.ts
import { getTableColumns } from "drizzle-orm";
import { getTableConfig as getTableConfig2 } from "drizzle-orm/pg-core";
function columnFor(entity, rowKey) {
  if (!entity.table) return void 0;
  const cols = getTableColumns(entity.table);
  return cols[rowKey];
}
async function followForeignKeyName(entity, column, value, ctx) {
  if (!entity.table) return null;
  const config = getTableConfig2(entity.table);
  for (const fk of config.foreignKeys) {
    const ref = fk.reference();
    if (ref.columns.length !== 1 || ref.columns[0].name !== column.name) continue;
    const target = ref.foreignColumns[0].table;
    const targetCols = getTableColumns(target);
    if (!targetCols.name) return null;
    const targetConfig = getTableConfig2(target);
    const targetKeyCol = ref.foreignColumns[0].name;
    return memo(
      ctx,
      `fk-name:${targetConfig.name}:${value}`,
      () => ctx.storage.bulkTokens.getNameByReference(
        targetConfig.name,
        targetKeyCol,
        value
      )
    );
  }
  return null;
}
function isDateColumn(column) {
  if (!column) return false;
  const t = column.columnType || "";
  return t.includes("Date") || t.includes("Timestamp");
}
function formatValue(value, column, format) {
  if (value == null || value === "") return null;
  if (value instanceof Date || isDateColumn(column)) {
    const d = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(d.getTime())) return String(value);
    return format ? formatPhpDate(d, format) : fmtDateShort(d);
  }
  if (Array.isArray(value)) {
    const parts = value.map((v) => v == null ? "" : String(v)).filter((v) => v !== "");
    return parts.length > 0 ? parts.join(", ") : null;
  }
  if (typeof value === "object") return null;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}
var init_field = __esm({
  "server/plugins/tokens/plugins/field.ts"() {
    "use strict";
    init_tokens();
    init_registry();
    init_types();
    init_entity_location();
    init_row_key();
    init_php_date();
    registerTokenPlugin({
      metadata: {
        id: "token.field",
        name: "Field",
        shortLabel: "field",
        description: "A named field of the current entity",
        segmentName: "field",
        inputTypes: ["*"],
        outputType: "value",
        args: {
          name: {
            required: true,
            description: "Field name as defined in the schema (snake_case or camelCase)"
          },
          format: {
            description: "PHP-style date format for date fields (e.g. Y-m-d)"
          },
          default: {
            description: "Fallback text when the field is empty"
          }
        }
      },
      async resolve(entity, args, ctx) {
        const e = entity;
        if (!e || typeof e !== "object" || !e.row) return null;
        const fallback = args.default || null;
        if (normalizeFieldName(args.name) === ENTITY_PATH_FIELD && entityDeclaresLocation(e.kind)) {
          return resolveEntityPath(e) ?? fallback;
        }
        const key = resolveRowKey(e, args.name);
        if (!key) return fallback;
        const value = e.row[key];
        if (value == null || value === "") return fallback;
        const column = columnFor(e, key);
        if (column && typeof value === "string") {
          const refName = await followForeignKeyName(e, column, value, ctx);
          if (refName) return refName;
        }
        return formatValue(value, column, args.format) ?? fallback;
      },
      sampleValue(args) {
        return args.default || `\xAB${args.name || "field"}\xBB`;
      }
    });
  }
});

// server/plugins/tokens/plugins/options.ts
import { getTableConfig as getTableConfig3 } from "drizzle-orm/pg-core";
function optionsStorage() {
  if (!storage) storage = createUnifiedOptionsStorage();
  return storage;
}
function optionsTargets() {
  if (targetCache) return targetCache;
  const map = /* @__PURE__ */ new Map();
  for (const type of Object.keys(optionsMetadata)) {
    const table = optionsMetadata[type].table;
    const name = getTableConfig3(table).name;
    map.set(name, { type, kind: name, table });
  }
  targetCache = map;
  return map;
}
function ownerOf(metadata) {
  const { outputType, entityTable, requiredComponent } = metadata;
  if (!entityTable || outputType === "value" || outputType === "root") return null;
  if (optionsTargets().has(outputType)) return null;
  return { kind: outputType, table: entityTable, requiredComponent };
}
function ensureOptionsEntityKind(target) {
  const id = `token.options.${target.type}`;
  if (tokenPluginRegistry.has(id)) return;
  const meta = optionsMetadata[target.type];
  registerTokenPlugin({
    metadata: {
      id,
      name: meta.displayName,
      description: `Descriptor for the ${meta.singularName.toLowerCase()} options entity kind`,
      // Never matches as a segment (`inputTypes: []`) — it exists so the
      // kind has a field catalog, a default leaf and sample data.
      segmentName: `__${target.kind}`,
      inputTypes: [],
      outputType: target.kind,
      entityTable: target.table,
      defaultLeaf: "name",
      hiddenFromPicker: true,
      requiredComponent: meta.requiredComponent,
      // Reference data is not personal data, but a preview with no record
      // has no option to show either: render an obviously-fake label, the
      // way every other sampled entity does.
      sampleSets: [
        {
          id: DEFAULT_SAMPLE_SET_ID,
          label: "Sample data",
          values: {
            name: `Sample ${meta.singularName}`,
            description: `Sample ${meta.singularName.toLowerCase()} description`
          }
        }
      ]
    },
    async resolve() {
      return null;
    }
  });
}
function registerOptionsRelation(owner, target, column) {
  const id = `token.options_relation.${owner.kind}.${target.kind}`;
  if (tokenPluginRegistry.has(id)) return null;
  const meta = optionsMetadata[target.type];
  ensureOptionsEntityKind(target);
  registerTokenPlugin({
    metadata: {
      id,
      name: meta.singularName,
      description: `The ${meta.singularName.toLowerCase()} this record references (${column})`,
      segmentName: target.kind,
      inputTypes: [owner.kind],
      outputType: target.kind,
      entityTable: target.table,
      defaultLeaf: "name",
      generated: true,
      // Kept out of the flat bulk-messaging catalog (one entry per
      // options table per entity would bury it); the token browser walks
      // hidden relations, so an author who navigated here still sees it.
      hiddenFromPicker: true,
      // The options type's own component decides whether its data exists
      // at all; where it has none, the owner's gate is the honest one.
      requiredComponent: meta.requiredComponent ?? owner.requiredComponent
    },
    async resolve(entity, _args, ctx) {
      const e = tokenEntityOf(entity, owner.kind);
      if (!e) return null;
      const key = resolveRowKey(e, column);
      if (!key) return null;
      const value = e.row[key];
      if (typeof value !== "string" || value === "") return null;
      const row = await memo(ctx, `options-row:${target.kind}:${value}`, async () => {
        const found = await optionsStorage().get(target.type, value);
        return found ?? null;
      });
      if (!row) return null;
      return { kind: target.kind, row, table: target.table };
    }
  });
  return id;
}
function registerOptionsTokens() {
  return sweep();
}
var storage, targetCache, sweep;
var init_options = __esm({
  "server/plugins/tokens/plugins/options.ts"() {
    "use strict";
    init_unified_options();
    init_registry();
    init_relation_sweep();
    init_sample_sets();
    init_types();
    init_field();
    storage = null;
    targetCache = null;
    sweep = createRelationSweep({
      label: "options",
      ownerOf,
      targetFor(tableName) {
        const target = optionsTargets().get(tableName);
        if (!target) return null;
        return { kind: target.kind, table: target.table, meta: target };
      },
      register(owner, target, column) {
        return registerOptionsRelation(owner, target.meta, column);
      }
    });
  }
});

// server/plugins/tokens/plugins/entity-relations.ts
import { getTableConfig as getTableConfig4 } from "drizzle-orm/pg-core";
function isOptionsTable(tableName) {
  if (!optionsTableNames) {
    optionsTableNames = new Set(
      Object.keys(optionsMetadata).map(
        (type) => getTableConfig4(optionsMetadata[type].table).name
      )
    );
  }
  return optionsTableNames.has(tableName);
}
function kindAuthorityRank(inputTypes) {
  if (inputTypes.length === 0) return 0;
  if (inputTypes.includes("root")) return 1;
  return 2;
}
function entityKindsByTable() {
  const version = tokenRegistryVersion();
  if (kindIndex && kindIndex.version === version) return kindIndex.byTable;
  const byKind = /* @__PURE__ */ new Map();
  const contested = /* @__PURE__ */ new Set();
  const claimedBy = /* @__PURE__ */ new Map();
  for (const plugin of tokenPluginRegistry.list()) {
    const m = plugin.metadata;
    if (!m.entityTable) continue;
    if (m.outputType === "value" || m.outputType === "root") continue;
    const tableName = getTableConfig4(m.entityTable).name;
    if (isOptionsTable(tableName)) continue;
    const claimant = claimedBy.get(tableName);
    if (claimant === void 0) claimedBy.set(tableName, m.outputType);
    else if (claimant !== m.outputType) contested.add(tableName);
    const existing = byKind.get(m.outputType);
    const rank = kindAuthorityRank(m.inputTypes);
    if (!existing) {
      byKind.set(m.outputType, {
        kind: m.outputType,
        table: m.entityTable,
        tableName,
        rank,
        label: m.name,
        requiredComponent: m.requiredComponent,
        entityFields: [...m.entityFields ?? []],
        entityFieldsOpen: m.entityFieldsOpen === true,
        load: m.previewEntity?.load
      });
      continue;
    }
    if (rank < existing.rank) {
      existing.rank = rank;
      existing.label = m.name;
      existing.requiredComponent = m.requiredComponent;
      existing.table = m.entityTable;
      existing.tableName = tableName;
    }
    for (const f of m.entityFields ?? []) {
      if (!existing.entityFields.includes(f)) existing.entityFields.push(f);
    }
    if (m.entityFieldsOpen) existing.entityFieldsOpen = true;
    if (m.previewEntity?.load) existing.load = m.previewEntity.load;
  }
  const byTable = /* @__PURE__ */ new Map();
  for (const info of byKind.values()) {
    if (contested.has(info.tableName)) continue;
    byTable.set(info.tableName, info);
  }
  if (contested.size > 0) {
    logger.warn(
      `Token tables claimed by more than one entity kind (${[...contested].join(", ")}); no entity relations generated into them \u2014 a segment named after its target kind cannot say which kind is meant.`,
      { service: "tokens" }
    );
  }
  kindIndex = { version, byTable };
  return byTable;
}
function ownerOf2(metadata) {
  const { outputType, entityTable, requiredComponent } = metadata;
  if (!entityTable || outputType === "value" || outputType === "root") return null;
  const tableName = getTableConfig4(entityTable).name;
  if (isOptionsTable(tableName)) return null;
  const info = entityKindsByTable().get(tableName);
  return {
    kind: outputType,
    table: entityTable,
    requiredComponent: info?.kind === outputType ? info.requiredComponent : requiredComponent
  };
}
function relationDeclared(targetKind, ownerKind) {
  return tokenPluginRegistry.list().some((p) => {
    const m = p.metadata;
    if (!m.inputTypes.includes(ownerKind) && !m.inputTypes.includes("*")) {
      return false;
    }
    return m.segmentName === targetKind || m.outputType === targetKind;
  });
}
async function loadTargetEntity(info, foreignColumn, value, ctx) {
  const load = info.load;
  if (load && foreignColumn === "id") {
    const loaded = await memo(ctx, `entity-load:${info.kind}:${value}`, async () => {
      return await load(ctx.storage, value) ?? null;
    });
    return loaded?.entity ?? null;
  }
  const row = await memo(
    ctx,
    `entity-row:${info.tableName}:${foreignColumn}:${value}`,
    async () => {
      return await ctx.storage.bulkTokens.getRowByReference(
        info.tableName,
        foreignColumn,
        value
      );
    }
  );
  if (!row) return null;
  return { kind: info.kind, row, table: info.table };
}
function registerEntityRelation(owner, info, column, foreignColumn) {
  if (owner.kind === info.kind) return null;
  const id = `token.entity_relation.${owner.kind}.${info.kind}`;
  if (tokenPluginRegistry.has(id)) return null;
  if (relationDeclared(info.kind, owner.kind)) return null;
  const viaLoader = Boolean(info.load) && foreignColumn === "id";
  const advertisesDerived = info.entityFields.length > 0 || info.entityFieldsOpen;
  if (!viaLoader && advertisesDerived) {
    logger.debug(
      `No entity relation generated for "${owner.kind}.${info.kind}" (${column}): the kind advertises derived fields but declares no way to load one of its records by id.`,
      { service: "tokens" }
    );
    return null;
  }
  const label = info.label.toLowerCase();
  registerTokenPlugin({
    metadata: {
      id,
      name: info.label,
      description: `The ${label} this record references (${column})`,
      segmentName: info.kind,
      inputTypes: [owner.kind],
      outputType: info.kind,
      entityTable: info.table,
      generated: true,
      ...viaLoader && info.entityFields.length > 0 ? { entityFields: [...info.entityFields] } : {},
      ...viaLoader && info.entityFieldsOpen ? { entityFieldsOpen: true } : {},
      // Kept out of the flat bulk-messaging catalog (one entry per
      // relation per entity would bury it); a surface that seeds real
      // records walks the full registry, and the token browser walks
      // hidden relations, so an author still finds it.
      hiddenFromPicker: true,
      // The target kind's own component decides whether its data exists
      // at all; where it has none, the owner's gate is the honest one.
      requiredComponent: info.requiredComponent ?? owner.requiredComponent
    },
    async resolve(entity, _args, ctx) {
      const e = tokenEntityOf(entity, owner.kind);
      if (!e) return null;
      const key = resolveRowKey(e, column);
      if (!key) return null;
      const value = e.row[key];
      if (typeof value !== "string" || value === "") return null;
      return await loadTargetEntity(info, foreignColumn, value, ctx);
    }
  });
  return id;
}
function registerEntityRelationTokens() {
  return sweep2();
}
var optionsTableNames, kindIndex, sweep2;
var init_entity_relations = __esm({
  "server/plugins/tokens/plugins/entity-relations.ts"() {
    "use strict";
    init_logger();
    init_unified_options();
    init_registry();
    init_relation_sweep();
    init_types();
    init_field();
    optionsTableNames = null;
    kindIndex = null;
    sweep2 = createRelationSweep({
      label: "entity",
      ownerOf: ownerOf2,
      targetFor(tableName) {
        const info = entityKindsByTable().get(tableName);
        if (!info) return null;
        return { kind: info.kind, table: info.table, meta: info };
      },
      register(owner, target, column, foreignColumn) {
        return registerEntityRelation(owner, target.meta, column, foreignColumn);
      },
      // Unlike reference data, these targets ARE plugins: a kind registered
      // by a late-imported module is a table the already-walked owners were
      // walked without.
      targetsSignature() {
        return [...entityKindsByTable().keys()].sort().join(",");
      }
    });
  }
});

// server/plugins/tokens/plugins/entity-paths.ts
function segmentDeclared(name, kind) {
  return tokenPluginRegistry.list().some(
    (p) => p.metadata.segmentName === name && !p.metadata.generated && p.metadata.inputTypes.includes(kind)
  );
}
function describe(location, absolute) {
  const what = absolute ? "Absolute link to" : "Relative path of";
  if (location.borrowed) {
    const owner = location.declaration.tabEntity.replace(/_/g, " ");
    return `${what} the page that LISTS this record \u2014 the ${owner} ${location.defaultTab.label.toLowerCase()} page it appears on, not a page for this record itself`;
  }
  return `${what} this record's page (add tab="\u2026" for one of its sub-pages)`;
}
function entityOf(entity) {
  const e = entity;
  return e && typeof e === "object" && e.row ? e : null;
}
function registerLeavesFor(location) {
  const kind = location.kind;
  const ids = [];
  const choices = tabChoicesForKind(kind);
  const tabArg = {
    tab: {
      default: location.declaration.defaultTab,
      description: `Which of the ${location.kindLabel.toLowerCase()} page's tabs to link to`,
      choices
    }
  };
  const samplePath = sampleEntityPath(kind) ?? "";
  if (!segmentDeclared(ENTITY_PATH_SEGMENT, kind)) {
    registerTokenPlugin({
      metadata: {
        id: `token.leaf.path.${kind}`,
        name: "Link path",
        shortLabel: "link path",
        description: describe(location, false),
        segmentName: ENTITY_PATH_SEGMENT,
        inputTypes: [kind],
        outputType: "value",
        args: tabArg,
        generated: true,
        requiredComponent: location.requiredComponent,
        defaultValue: "",
        example: samplePath
      },
      async resolve(entity, args) {
        const e = entityOf(entity);
        if (!e) return null;
        return resolveEntityPath(e, args.tab);
      },
      // Argument-dependent sample: a fixed example would show the
      // record's own page while the author asked for a sub-page.
      sampleValue(args) {
        return sampleEntityPath(kind, args.tab) ?? "";
      }
    });
    ids.push(`token.leaf.path.${kind}`);
  }
  if (!segmentDeclared(ENTITY_URL_SEGMENT, kind)) {
    registerTokenPlugin({
      metadata: {
        id: `token.leaf.url.${kind}`,
        name: "Link URL",
        shortLabel: "link URL",
        description: describe(location, true),
        segmentName: ENTITY_URL_SEGMENT,
        inputTypes: [kind],
        outputType: "value",
        args: tabArg,
        generated: true,
        requiredComponent: location.requiredComponent,
        defaultValue: "",
        // The same origin {{system.base_url}} advertises in the picker;
        // a real preview renders the deployment's real one.
        example: `https://example.com${samplePath}`
      },
      async resolve(entity, args) {
        const e = entityOf(entity);
        if (!e) return null;
        const path = resolveEntityPath(e, args.tab);
        if (!path) return null;
        return `${absoluteBaseUrl()}${path}`;
      },
      sampleValue(args) {
        const path = sampleEntityPath(kind, args.tab);
        if (!path) return "";
        return `${absoluteBaseUrl()}${path}`;
      }
    });
    ids.push(`token.leaf.url.${kind}`);
  }
  return ids;
}
function registerEntityPathTokens() {
  const swept = /* @__PURE__ */ new Set();
  let generating = false;
  function sweep3() {
    const generated2 = [];
    generating = true;
    try {
      for (const location of entityLocations().values()) {
        if (swept.has(location.kind)) continue;
        swept.add(location.kind);
        generated2.push(...registerLeavesFor(location));
      }
    } finally {
      generating = false;
    }
    return generated2;
  }
  const generated = sweep3();
  onTokenPluginRegistered(() => {
    if (generating) return;
    const late = sweep3();
    if (late.length) {
      logger.info("Token path/url leaves generated for a late entity kind", {
        service: "tokens",
        plugins: late
      });
    }
  });
  return generated;
}
var init_entity_paths = __esm({
  "server/plugins/tokens/plugins/entity-paths.ts"() {
    "use strict";
    init_logger();
    init_base_url();
    init_registry();
    init_entity_location();
  }
});

// server/plugins/tokens/tree.ts
function kindLabel(type, plugins) {
  const owner = plugins.find(
    (p) => p.metadata.outputType === type && (p.metadata.inputTypes.includes("root") || p.metadata.inputTypes.length === 0)
  ) ?? plugins.find((p) => p.metadata.outputType === type);
  return owner?.metadata.name ?? type;
}
function defaultLeafOf(type, plugins) {
  return plugins.find(
    (p) => p.metadata.outputType === type && p.metadata.defaultLeaf !== void 0
  )?.metadata.defaultLeaf;
}
function componentAllowsChoice(component) {
  if (!component) return true;
  return component.split("|").some((c) => isComponentEnabledSync(c.trim()));
}
function offeredArgs(args) {
  if (!args) return void 0;
  const out = {};
  for (const [name, spec] of Object.entries(args)) {
    out[name] = spec.choices ? {
      ...spec,
      choices: spec.choices.filter(
        (c) => c.value === spec.default || componentAllowsChoice(c.component)
      )
    } : spec;
  }
  return out;
}
function argSuffix(args) {
  const entries = Object.entries(args ?? {}).filter(
    ([, spec]) => spec.required || spec.default !== void 0
  );
  const required = entries.filter(([, spec]) => spec.required);
  if (required.length === 0) return { text: "", needsArgument: false };
  const text = required.map(([name, spec]) => `${name}="${spec.default ?? ""}"`).join(", ");
  const needsArgument = required.some(([, spec]) => spec.default === void 0);
  return { text: `(${text})`, needsArgument };
}
function listTokenTreeRoots(rootNames) {
  const plugins = tokenPluginRegistry.listEnabledSync();
  const out = [];
  for (const name of rootNames) {
    if (out.some((r) => r.name === name)) continue;
    const plugin = plugins.find(
      (p) => p.metadata.segmentName === name && p.metadata.inputTypes.includes("root")
    );
    if (!plugin) continue;
    out.push({
      name,
      label: plugin.metadata.name,
      description: plugin.metadata.description,
      type: plugin.metadata.outputType,
      contextRoot: Boolean(plugin.metadata.contextRoot),
      recipientRooted: Boolean(plugin.metadata.recipientRooted),
      defaultLeaf: defaultLeafOf(plugin.metadata.outputType, plugins)
    });
  }
  return out;
}
function tokenTypesReachableFrom(rootNames) {
  const seen = /* @__PURE__ */ new Set();
  const queue = listTokenTreeRoots(rootNames).map((root) => root.type);
  while (queue.length > 0) {
    const type = queue.shift();
    if (seen.has(type)) continue;
    seen.add(type);
    for (const child of expandTokenType(type).children) {
      if (child.kind !== "relation" || !child.outputType) continue;
      if (!seen.has(child.outputType)) queue.push(child.outputType);
    }
  }
  return seen;
}
function expandTokenType(type) {
  const plugins = tokenPluginRegistry.listEnabledSync();
  const fieldIndex = buildTokenFieldIndex()[type];
  const children = [];
  for (const plugin of plugins) {
    const meta = plugin.metadata;
    const applies = meta.inputTypes.includes(type) || meta.inputTypes.includes("*") && type !== "root" && type !== "value";
    if (!applies) continue;
    if (meta.segmentName === "field") continue;
    const { text, needsArgument } = argSuffix(meta.args);
    if (meta.outputType === "value") {
      children.push({
        kind: "leaf",
        segment: meta.segmentName,
        label: meta.name,
        description: meta.description,
        suffix: `.${meta.segmentName}${text}`,
        args: offeredArgs(meta.args),
        needsArgument,
        defaultValue: meta.defaultValue,
        example: meta.example
      });
    } else {
      children.push({
        kind: "relation",
        segment: meta.segmentName,
        label: meta.name,
        description: meta.description,
        suffix: `.${meta.segmentName}${text}`,
        outputType: meta.outputType,
        args: offeredArgs(meta.args),
        needsArgument,
        defaultLeaf: defaultLeafOf(meta.outputType, plugins)
      });
    }
  }
  const fieldsOpen = Boolean(fieldIndex?.open);
  for (const name of fieldIndex?.names ?? []) {
    children.push({
      kind: "field",
      segment: "field",
      label: name,
      suffix: `.field(name="${name}")`
    });
  }
  if (fieldsOpen) {
    children.push({
      kind: "field",
      segment: "field",
      label: "Field\u2026",
      description: "Any field of this record \u2014 name it",
      suffix: '.field(name="")',
      args: { name: { required: true, description: "Field name on this record" } },
      needsArgument: true
    });
  }
  return {
    type,
    label: kindLabel(type, plugins),
    fieldsOpen,
    children
  };
}
function matches(query, ...candidates) {
  return candidates.some((c) => c !== void 0 && c.toLowerCase().includes(query));
}
function searchTokenTree(rootNames, query, opts = {}) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const limit = opts.limit ?? SEARCH_LIMIT;
  const maxDepth = opts.maxDepth ?? SEARCH_MAX_DEPTH;
  const expansions = /* @__PURE__ */ new Map();
  const expand = (type) => {
    let e = expansions.get(type);
    if (!e) {
      e = expandTokenType(type);
      expansions.set(type, e);
    }
    return e;
  };
  const hits = [];
  const seen = /* @__PURE__ */ new Set();
  const push = (hit) => {
    if (seen.has(hit.expression)) return;
    seen.add(hit.expression);
    hits.push(hit);
  };
  const scoreOf = (...names) => {
    const lower = names.filter((n) => n !== void 0).map((n) => n.toLowerCase());
    if (lower.some((n) => n === q)) return 0;
    if (lower.some((n) => n.startsWith(q))) return 1;
    if (lower.some((n) => n.includes(q))) return 2;
    return 3;
  };
  const collectLimit = limit * 4;
  const queue = [];
  for (const root of listTokenTreeRoots(rootNames)) {
    const rootMatched = matches(q, root.name, root.label);
    if (rootMatched && root.defaultLeaf !== void 0) {
      push({
        expression: root.name,
        path: [root.label],
        kind: "root",
        label: root.label,
        description: root.description,
        score: scoreOf(root.name, root.label),
        depth: 0
      });
    }
    queue.push({
      expression: root.name,
      path: [root.label],
      type: root.type,
      depth: 1,
      pathMatched: rootMatched
    });
  }
  let expanded = 0;
  while (queue.length > 0 && hits.length < collectLimit && expanded < SEARCH_MAX_NODES) {
    const node = queue.shift();
    expanded++;
    if (node.depth >= maxDepth) continue;
    for (const child of expand(node.type).children) {
      if (child.kind === "field" && child.needsArgument) continue;
      const childMatched = matches(q, child.segment, child.label);
      const include = childMatched || node.pathMatched;
      const expression = `${node.expression}${child.suffix}`;
      const path = [...node.path, child.label];
      if (child.kind === "relation") {
        if (include && child.defaultLeaf !== void 0 && !child.needsArgument) {
          push({
            expression,
            path,
            kind: "relation",
            label: child.label,
            description: child.description,
            score: scoreOf(child.segment, child.label),
            depth: node.depth
          });
        }
        if (node.depth + 1 < maxDepth && child.outputType && !child.needsArgument) {
          queue.push({
            expression,
            path,
            type: child.outputType,
            depth: node.depth + 1,
            pathMatched: node.pathMatched || childMatched
          });
        }
        continue;
      }
      if (include && !child.needsArgument) {
        push({
          expression,
          path,
          kind: child.kind,
          label: child.label,
          description: child.description,
          score: scoreOf(child.segment, child.label),
          depth: node.depth
        });
      }
      if (hits.length >= collectLimit) break;
    }
  }
  return hits.map((hit, i) => ({ hit, i })).sort(
    (a, b) => a.hit.score - b.hit.score || a.hit.depth - b.hit.depth || a.i - b.i
  ).slice(0, limit).map(({ hit }) => {
    const { score: _score, depth: _depth, ...rest } = hit;
    return rest;
  });
}
var SEARCH_MAX_DEPTH, SEARCH_LIMIT, SEARCH_MAX_NODES;
var init_tree = __esm({
  "server/plugins/tokens/tree.ts"() {
    "use strict";
    init_tokens();
    init_registry();
    init_evaluate();
    init_component_cache();
    SEARCH_MAX_DEPTH = MAX_CHAIN_DEPTH;
    SEARCH_LIMIT = 60;
    SEARCH_MAX_NODES = 400;
  }
});

// server/plugins/tokens/plugins/compliance.ts
function currentYearMonth(now = /* @__PURE__ */ new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}
async function loadWizardName(wizardTypeId) {
  const { wizardPluginRegistry } = await import("./registry-BU5EEJWM.js");
  const plugin = wizardPluginRegistry.get(wizardTypeId);
  return plugin?.name?.trim() || null;
}
async function loadAccountName(ctx, siriusId) {
  return memo(ctx, `compliance:account-name:${siriusId}`, async () => {
    const account = await ctx.storage.ledger.accounts.getBySiriusId(siriusId);
    if (!account) return null;
    return account.name?.trim() || null;
  });
}
function composeComplianceMessage(employerName, wizardName, date, accountName) {
  return `I am the example compliance message for ${employerName} for uploads of type ${wizardName} (${date}). I am operating against account ${accountName}. Hear me roar.`;
}
var COMPONENT;
var init_compliance = __esm({
  "server/plugins/tokens/plugins/compliance.ts"() {
    "use strict";
    init_registry();
    init_types();
    COMPONENT = "ledger";
    registerTokenPlugin({
      metadata: {
        id: "token.employer.compliance_message",
        name: "Compliance message",
        shortLabel: "compliance message",
        description: "The employer's compliance message for one upload type and period, measured against one ledger account",
        segmentName: "compliance_message",
        inputTypes: ["employer"],
        outputType: "value",
        // The `account` argument is meaningless without the ledger. Gating is
        // OFFER-only: a template already naming this token keeps validating
        // and renders blank while the component is off.
        requiredComponent: COMPONENT,
        args: {
          wizard: {
            required: true,
            description: 'Wizard type id of the upload type, as listed by the Upload Type select on the employer compliance page (e.g. "gbhet_legal_workers_monthly")'
          },
          account: {
            required: true,
            description: "Sirius ID of the ledger account to measure against"
          },
          date: {
            required: false,
            description: "Reporting period as YYYY-MM. Defaults to the current year-month when omitted."
          }
        },
        // Fallback for a persona that does not name this leaf; the three
        // employer personas each supply their own sentence. The date is a
        // fixed sample, not the current month: this runs once at
        // registration, so a computed value would freeze at boot.
        example: composeComplianceMessage(
          "Olympus Mons Freight",
          "Monthly Hours Upload",
          "2049-07",
          "Health & Welfare Trust"
        )
      },
      async resolve(entity, args, ctx) {
        const employer = tokenEntityOf(entity, "employer");
        const employerName = typeof employer?.row.name === "string" ? employer.row.name.trim() : "";
        if (!employerName) return null;
        const wizardTypeId = (args.wizard ?? "").trim();
        const accountSiriusId = (args.account ?? "").trim();
        if (!wizardTypeId || !accountSiriusId) return null;
        const date = (args.date ?? "").trim() || currentYearMonth();
        const [wizardName, accountName] = await Promise.all([
          loadWizardName(wizardTypeId),
          loadAccountName(ctx, accountSiriusId)
        ]);
        if (!wizardName || !accountName) return null;
        return composeComplianceMessage(
          employerName,
          wizardName,
          date,
          accountName
        );
      }
    });
  }
});

// server/plugins/tokens/plugins/employer.ts
var EMPLOYER_SAMPLE_SETS, EMPLOYER_ROOT_NAME;
var init_employer = __esm({
  "server/plugins/tokens/plugins/employer.ts"() {
    "use strict";
    init_schema3();
    init_registry();
    init_types();
    init_worker();
    init_compliance();
    EMPLOYER_SAMPLE_SETS = [
      {
        id: "martian",
        label: "Martian",
        values: {
          name: "Olympus Mons Freight",
          sirius_id: "SAMPLE-E01",
          compliance_message: composeComplianceMessage(
            "Olympus Mons Freight",
            "Regolith Haulage Hours",
            "2049-07",
            "Tharsis Health & Welfare Trust"
          )
        }
      },
      {
        id: "historical",
        label: "Historical",
        values: {
          name: "Difference Engine Works",
          sirius_id: "SAMPLE-E02",
          compliance_message: composeComplianceMessage(
            "Difference Engine Works",
            "Analytical Shift Returns",
            "1843-12",
            "Menabrea Benevolent Fund"
          )
        }
      },
      {
        id: "mythological",
        label: "Mythological",
        values: {
          name: "Ithaka Shipping Company",
          sirius_id: "SAMPLE-E03",
          compliance_message: composeComplianceMessage(
            "Ithaka Shipping Company",
            "Voyage Manifest Upload",
            "1184-04",
            "Penelope Pension Trust"
          )
        }
      }
    ];
    EMPLOYER_ROOT_NAME = "employer";
    registerTokenPlugin({
      metadata: {
        id: "token.employer",
        name: "Employer",
        description: "The recipient's employer (home employer or first linked employer)",
        segmentName: EMPLOYER_ROOT_NAME,
        inputTypes: ["root"],
        outputType: "employer",
        entityTable: employers,
        defaultLeaf: "name",
        recipientRooted: true,
        sampleSets: EMPLOYER_SAMPLE_SETS,
        // An employer has its own page.
        entityLocation: {
          tabEntity: "employer",
          idField: "id",
          defaultTab: "details"
        },
        // The employer detail page reads an employer behind
        // `employer.steward.view`; preview enforces that same policy per
        // employer rather than inventing a stricter or looser one.
        previewEntity: {
          gate: { scope: "record", policy: "employer.steward.view" },
          async load(storage2, id) {
            const row = await storage2.bulkTokens.getEmployerRow(id);
            if (!row) return null;
            return {
              entity: { kind: "employer", row, table: employers },
              label: typeof row.name === "string" && row.name || `Employer ${id.slice(0, 8)}`
            };
          }
        }
      },
      async resolve(_entity, _args, ctx) {
        const seeded = ctx.roots.employer;
        if (seeded) return seeded;
        if (!ctx.contactId) return null;
        const contactId = ctx.contactId;
        const row = await memo(ctx, `employer-row:${contactId}`, async () => {
          const worker = await loadWorkerEntity(ctx, contactId);
          const employerId = worker?.row.homeEmployerId || (Array.isArray(worker?.row.employerIds) ? worker.row.employerIds[0] : void 0) || null;
          if (employerId) {
            const emp = await ctx.storage.bulkTokens.getEmployerRow(employerId);
            if (emp) return emp;
          }
          const linked = await ctx.storage.bulkTokens.getFirstEmployerLinkRowForContact(contactId);
          return linked ?? null;
        });
        if (!row) return null;
        const out = { kind: "employer", row, table: employers };
        return out;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.worker.home_employer",
        name: "Home employer",
        description: "The worker's home employer (falling back to first employment)",
        segmentName: "home_employer",
        inputTypes: ["worker"],
        outputType: "employer",
        entityTable: employers,
        defaultLeaf: "name"
      },
      async resolve(entity, _args, ctx) {
        const w = tokenEntityOf(entity, "worker");
        if (!w) return null;
        const employerId = w.row.homeEmployerId ?? (Array.isArray(w.row.employerIds) ? w.row.employerIds[0] : null) ?? null;
        if (typeof employerId !== "string") return null;
        const row = await memo(ctx, `employer-row-by-id:${employerId}`, async () => {
          return await ctx.storage.bulkTokens.getEmployerRow(employerId) ?? null;
        });
        if (!row) return null;
        const out = { kind: "employer", row, table: employers };
        return out;
      }
    });
  }
});

// server/plugins/tokens/plugins/employer-contact.ts
var EMPLOYER_CONTACT_ENTITY_KIND, EMPLOYER_CONTACT_ROOT_NAME;
var init_employer_contact = __esm({
  "server/plugins/tokens/plugins/employer-contact.ts"() {
    "use strict";
    init_schema3();
    init_registry();
    EMPLOYER_CONTACT_ENTITY_KIND = "employer_contact";
    EMPLOYER_CONTACT_ROOT_NAME = "employer_contact";
    registerTokenPlugin({
      metadata: {
        id: "token.employer_contact",
        name: "Employer contact",
        description: "Descriptor for the employer-contact link entity kind",
        segmentName: "__employer_contact",
        inputTypes: [],
        outputType: EMPLOYER_CONTACT_ENTITY_KIND,
        entityTable: employerContacts,
        hiddenFromPicker: true,
        // The link has its own page — the employer-contact tabs.
        entityLocation: {
          tabEntity: "employer_contact",
          idField: "id",
          defaultTab: "view"
        },
        // Reading an employer contact is a read of that EMPLOYER's contact
        // list: `/api/employer-contacts/:id` gates on `employer.manage` for
        // the employer behind the link, so the gate subject is the employer
        // id the record yields, not the link's own id.
        previewEntity: {
          gate: { scope: "record", policy: "employer.manage" },
          async load(storage2, id) {
            const row = await storage2.employerContacts.get(id);
            if (!row) return null;
            return {
              entity: {
                kind: EMPLOYER_CONTACT_ENTITY_KIND,
                // The link's OWN columns. The nested contact and contact
                // type the storage read joins in are other kinds' records,
                // reached through this one's relations — merging them onto
                // the row would give the link fields it does not have.
                row: {
                  id: row.id,
                  employerId: row.employerId,
                  contactId: row.contactId,
                  contactTypeId: row.contactTypeId
                },
                table: employerContacts
              },
              label: typeof row.contact?.displayName === "string" && row.contact.displayName || `Employer contact ${id.slice(0, 8)}`,
              gateEntityId: row.employerId
            };
          },
          // The link IS the addressee: a message composed to an employer
          // contact goes to the person behind it, so the recipient-side
          // roots resolve from them rather than from a sample persona.
          recipientContactIdOf(row) {
            return typeof row.contactId === "string" ? row.contactId : void 0;
          }
        }
      },
      async resolve() {
        return null;
      }
    });
  }
});

// server/plugins/tokens/plugins/trust-provider.ts
var TRUST_PROVIDERS_COMPONENT, PROVIDER_ENTITY_KIND, PROVIDER_CONTACT_ENTITY_KIND, PROVIDER_CONTACT_ROOT_NAME, PROVIDER_SAMPLE_SETS;
var init_trust_provider = __esm({
  "server/plugins/tokens/plugins/trust-provider.ts"() {
    "use strict";
    init_schema3();
    init_registry();
    TRUST_PROVIDERS_COMPONENT = "trust.providers";
    PROVIDER_ENTITY_KIND = "provider";
    PROVIDER_CONTACT_ENTITY_KIND = "provider_contact";
    PROVIDER_CONTACT_ROOT_NAME = "provider_contact";
    PROVIDER_SAMPLE_SETS = [
      { id: "martian", label: "Martian", values: { name: "Olympus Mons Health Plan" } },
      { id: "historical", label: "Historical", values: { name: "Babbage Mutual Assurance" } },
      { id: "mythological", label: "Mythological", values: { name: "Aegis Benefit Trust" } }
    ];
    registerTokenPlugin({
      metadata: {
        id: "token.provider",
        name: "Provider",
        description: "Descriptor for the trust provider entity kind",
        segmentName: "__provider",
        inputTypes: [],
        outputType: PROVIDER_ENTITY_KIND,
        entityTable: trustProviders,
        // `{{…provider}}` on its own means the provider's name — the only
        // field of the row that names it to a reader.
        defaultLeaf: "name",
        hiddenFromPicker: true,
        requiredComponent: TRUST_PROVIDERS_COMPONENT,
        sampleSets: PROVIDER_SAMPLE_SETS,
        // A provider has its own page.
        entityLocation: {
          tabEntity: "provider",
          idField: "id",
          defaultTab: "view"
        },
        // `/api/trust/provider/:id` is a staff read of the provider list —
        // a page gate, not a per-provider one, so it is asked once.
        previewEntity: {
          gate: { scope: "route", policy: "staff" },
          async load(storage2, id) {
            const row = await storage2.trustProviders.getTrustProvider(id);
            if (!row) return null;
            return {
              entity: { kind: PROVIDER_ENTITY_KIND, row, table: trustProviders },
              label: typeof row.name === "string" && row.name || `Provider ${id.slice(0, 8)}`
            };
          }
        }
      },
      async resolve() {
        return null;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.provider_contact",
        name: "Provider contact",
        description: "Descriptor for the provider-contact link entity kind",
        segmentName: "__provider_contact",
        inputTypes: [],
        outputType: PROVIDER_CONTACT_ENTITY_KIND,
        entityTable: trustProviderContacts,
        hiddenFromPicker: true,
        requiredComponent: TRUST_PROVIDERS_COMPONENT,
        entityLocation: {
          tabEntity: "provider_contact",
          idField: "id",
          defaultTab: "view"
        },
        // `/api/trust-provider-contacts/:id` is a staff read: the same page
        // gate, asked once rather than per record.
        previewEntity: {
          gate: { scope: "route", policy: "staff" },
          async load(storage2, id) {
            const row = await storage2.trustProviderContacts.get(id);
            if (!row) return null;
            return {
              entity: {
                kind: PROVIDER_CONTACT_ENTITY_KIND,
                // The link's OWN columns — see the employer-contact
                // descriptor for why the joined records stay out.
                row: {
                  id: row.id,
                  providerId: row.providerId,
                  contactId: row.contactId,
                  contactTypeId: row.contactTypeId
                },
                table: trustProviderContacts
              },
              label: typeof row.contact?.displayName === "string" && row.contact.displayName || `Provider contact ${id.slice(0, 8)}`
            };
          },
          // The link IS the addressee — see the employer-contact descriptor.
          recipientContactIdOf(row) {
            return typeof row.contactId === "string" ? row.contactId : void 0;
          }
        }
      },
      async resolve() {
        return null;
      }
    });
  }
});

// server/plugins/tokens/plugins/system.ts
function nowOf(entity, fallback) {
  const e = tokenEntityOf(entity, "system");
  return e?.row.now instanceof Date ? e.row.now : fallback;
}
var SAMPLE_DATE, SYSTEM_ROOT_NAME;
var init_system = __esm({
  "server/plugins/tokens/plugins/system.ts"() {
    "use strict";
    init_registry();
    init_types();
    init_php_date();
    SAMPLE_DATE = new Date((/* @__PURE__ */ new Date()).getFullYear(), 3, 17, 9, 30);
    SYSTEM_ROOT_NAME = "system";
    registerTokenPlugin({
      metadata: {
        id: "token.system",
        name: "System",
        description: "System values (site name, dates, year) independent of the recipient",
        segmentName: SYSTEM_ROOT_NAME,
        inputTypes: ["root"],
        outputType: "system",
        // Nothing to pick for this root, and nothing personal behind it (see
        // `seedless`): every preview — all-sample ones included — renders the
        // deployment's real origin and the real current date, so the author
        // can click the link and check the date format they wrote.
        seedless: true
      },
      async resolve(_entity, _args, ctx) {
        return { kind: "system", row: { now: ctx.now } };
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.system.siteName",
        name: "Site name",
        shortLabel: "site name",
        description: "The site's configured name",
        segmentName: "site_name",
        inputTypes: ["system"],
        outputType: "value",
        example: "Example Site"
      },
      async resolve(_entity, _args, ctx) {
        const setting = await memo(ctx, "system:site_name", () => ctx.storage.variables.getByName("site_name"));
        return typeof setting?.value === "string" ? setting.value : "";
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.leaf.year",
        name: "Current year",
        shortLabel: "current year",
        description: "Four-digit current year",
        segmentName: "year",
        inputTypes: ["system"],
        outputType: "value",
        defaultValue: String((/* @__PURE__ */ new Date()).getFullYear()),
        example: String((/* @__PURE__ */ new Date()).getFullYear())
      },
      async resolve(entity, _args, ctx) {
        return String(nowOf(entity, ctx.now).getFullYear());
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.leaf.baseUrl",
        name: "Base URL",
        shortLabel: "base URL",
        description: "Absolute site origin for use in links",
        segmentName: "base_url",
        inputTypes: ["system"],
        outputType: "value",
        defaultValue: "",
        example: "https://example.com"
      },
      async resolve(_entity, _args, _ctx) {
        const { absoluteBaseUrl: absoluteBaseUrl2 } = await import("./base-url-I7QZLCTC.js");
        return absoluteBaseUrl2();
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.leaf.dateToday",
        name: "Today's date",
        shortLabel: "today's date",
        description: "Today's date, e.g. Apr 17, 2026",
        segmentName: "dateToday",
        inputTypes: ["system"],
        outputType: "value",
        example: fmtDateShort(SAMPLE_DATE)
      },
      async resolve(entity, _args, ctx) {
        return fmtDateShort(nowOf(entity, ctx.now));
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.leaf.date",
        name: "Formatted date",
        shortLabel: "date (custom format)",
        description: `Today's date with a custom PHP-style format, e.g. date(format="Y-m-d")`,
        segmentName: "date",
        inputTypes: ["system"],
        outputType: "value",
        args: {
          format: {
            default: "l, F j, Y",
            description: "PHP-style date format string"
          }
        },
        example: formatPhpDate(SAMPLE_DATE, "l, F j, Y")
      },
      async resolve(entity, args, ctx) {
        return formatPhpDate(nowOf(entity, ctx.now), args.format ?? "l, F j, Y");
      },
      // Argument-dependent sample: a fixed `example` would contradict the
      // format the author actually asked for (a Y-m-d token previewing as
      // "Friday, April 17, 2026" is worse than no preview at all).
      sampleValue(args) {
        return formatPhpDate(SAMPLE_DATE, args.format ?? "l, F j, Y");
      }
    });
  }
});

// server/plugins/tokens/plugins/address.ts
var ADDRESS_SAMPLE_SETS;
var init_address = __esm({
  "server/plugins/tokens/plugins/address.ts"() {
    "use strict";
    init_schema3();
    init_registry();
    init_types();
    ADDRESS_SAMPLE_SETS = [
      {
        id: "martian",
        label: "Martian",
        values: {
          street: "1 Red Crater Way",
          city: "Olympus Mons",
          state: "MA",
          postal_code: "00000",
          zip: "00000",
          full: "1 Red Crater Way, Olympus Mons, MA 00000"
        }
      },
      {
        id: "historical",
        label: "Historical",
        values: {
          street: "17 St James's Square",
          city: "London",
          state: "ENG",
          postal_code: "SW1Y 4JU",
          zip: "SW1Y 4JU",
          full: "17 St James's Square, London, ENG SW1Y 4JU"
        }
      },
      {
        id: "mythological",
        label: "Mythological",
        values: {
          street: "1 Harbor Rd",
          city: "Ithaca",
          state: "NY",
          postal_code: "14850",
          zip: "14850",
          full: "1 Harbor Rd, Ithaca, NY 14850"
        }
      }
    ];
    registerTokenPlugin({
      metadata: {
        id: "token.address",
        name: "Postal address",
        description: "The contact's active postal address",
        segmentName: "address",
        inputTypes: ["contact", "worker"],
        outputType: "address",
        entityTable: contactPostal,
        entityFields: ["zip", "full"],
        // `{{contact.address}}` on its own means the one-line composed
        // address — what a human means by "their address".
        defaultLeaf: "full",
        args: {
          primary: {
            default: "true",
            description: 'When "true", only the primary active address; otherwise any active address'
          }
        },
        sampleSets: ADDRESS_SAMPLE_SETS
      },
      async resolve(entity, args, ctx) {
        const e = tokenEntityOf(entity, "contact") ?? tokenEntityOf(entity, "worker");
        if (!e) return null;
        const contactId = e.kind === "contact" ? e.row.id : e.row.contactId;
        if (typeof contactId !== "string") return null;
        const addresses = await memo(
          ctx,
          `addresses:${contactId}`,
          () => ctx.storage.contacts.addresses.getContactPostalByContact(contactId)
        );
        const primaryOnly = args.primary !== "false";
        const primary = addresses.find((a) => a.isPrimary && a.isActive);
        const addr = primaryOnly ? primary : primary || addresses.find((a) => a.isActive);
        if (!addr) return null;
        const full = [addr.street, addr.city, addr.state, addr.postalCode].filter(Boolean).join(", ") || null;
        const out = {
          kind: "address",
          row: { ...addr, zip: addr.postalCode, full },
          table: contactPostal
        };
        return out;
      }
    });
  }
});

// server/plugins/tokens/plugins/bulk-participant.ts
function composeBulkParticipantEntity(participant) {
  return {
    kind: BULK_PARTICIPANT_ENTITY_KIND,
    row: {
      ...participant.id ? { id: participant.id } : {},
      contactId: participant.contactId,
      medium: participant.medium
    }
  };
}
var BULK_PARTICIPANT_ENTITY_KIND, BULK_PARTICIPANT_ROOT_NAME, BULK_PARTICIPANT_FIELDS, BULK_PARTICIPANT_SAMPLE_SETS;
var init_bulk_participant = __esm({
  "server/plugins/tokens/plugins/bulk-participant.ts"() {
    "use strict";
    init_schema3();
    init_registry();
    init_types();
    init_contact();
    BULK_PARTICIPANT_ENTITY_KIND = "bulk_participant";
    BULK_PARTICIPANT_ROOT_NAME = "bulk_participant";
    BULK_PARTICIPANT_FIELDS = ["medium"];
    BULK_PARTICIPANT_SAMPLE_SETS = [
      { id: "martian", label: "Martian", values: { medium: "email" } },
      { id: "historical", label: "Historical", values: { medium: "postal" } },
      { id: "mythological", label: "Mythological", values: { medium: "sms" } }
    ];
    registerTokenPlugin({
      metadata: {
        id: "token.bulk_participant",
        name: "Bulk participant",
        description: "Descriptor for the bulk participant entity kind",
        segmentName: "__bulk_participant",
        inputTypes: [],
        outputType: BULK_PARTICIPANT_ENTITY_KIND,
        entityFields: BULK_PARTICIPANT_FIELDS,
        // `{{bulk_participant}}` on its own means the medium — the only
        // thing the send itself says.
        defaultLeaf: "medium",
        hiddenFromPicker: true,
        sampleSets: BULK_PARTICIPANT_SAMPLE_SETS,
        /**
         * Reading a participant is reading the person it is addressed to:
         * everything the record leads to — their name, their contact
         * details, their worker record — is theirs, and the participant row
         * itself says only how we are writing to them. So the gate is the
         * recipient's own `contact.view`, evaluated against the contact
         * (`gateEntityId`), exactly as seeding that contact directly would
         * be. Being allowed to edit this bulk message is not, by itself,
         * permission to render a template against one of its recipients.
         */
        previewEntity: {
          gate: { scope: "record", policy: "contact.view" },
          // A participant IS a send to this person, so previewing against
          // one renders `{{contact…}}` and `{{worker…}}` for them, the way
          // delivery does — not for a sample stranger standing beside a
          // real send.
          recipientContactIdOf: (row) => typeof row.contactId === "string" ? row.contactId : void 0,
          async load(storage2, id) {
            const row = await storage2.bulkParticipants.getById(id);
            if (!row) return null;
            const contact = await storage2.bulkTokens.getContactRow(row.contactId);
            const name = typeof contact?.displayName === "string" && contact.displayName || `Contact ${row.contactId.slice(0, 8)}`;
            return {
              entity: composeBulkParticipantEntity(row),
              label: `${name} \xB7 ${row.medium}`,
              gateEntityId: row.contactId
            };
          }
        }
      },
      async resolve() {
        return null;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.bulk_participant.contact",
        name: "Recipient",
        description: "The contact this send is addressed to",
        segmentName: "contact",
        inputTypes: [BULK_PARTICIPANT_ENTITY_KIND],
        outputType: "contact",
        entityTable: contacts,
        hiddenFromPicker: true,
        defaultLeaf: "display_name"
      },
      async resolve(entity, _args, ctx) {
        const p = tokenEntityOf(entity, BULK_PARTICIPANT_ENTITY_KIND);
        const contactId = p?.row.contactId;
        if (typeof contactId !== "string") return null;
        return loadContactEntity(ctx, contactId);
      }
    });
  }
});

// server/plugins/tokens/plugins/event.ts
var EVENT_ENVELOPE_KIND, EVENT_ROOT_NAME, SAMPLE_DATE2;
var init_event = __esm({
  "server/plugins/tokens/plugins/event.ts"() {
    "use strict";
    init_registry();
    init_types();
    init_php_date();
    EVENT_ENVELOPE_KIND = "event";
    EVENT_ROOT_NAME = "event";
    registerTokenPlugin({
      metadata: {
        id: "token.event",
        name: "Event",
        description: "The event that triggered this message: which event it was and when it fired",
        segmentName: "event",
        inputTypes: ["root"],
        outputType: EVENT_ENVELOPE_KIND,
        contextRoot: true,
        // A closed, framework-owned field set — the envelope is not a table
        // row, so there is nothing else to read off it.
        entityFields: ["type"],
        // `{{event}}` on its own means the event's type — the only field the
        // envelope carries, and the phrase a human uses to say WHICH event.
        defaultLeaf: "type"
      },
      async resolve(_entity, _args, ctx) {
        return ctx.roots.event ?? null;
      }
    });
    SAMPLE_DATE2 = new Date((/* @__PURE__ */ new Date()).getFullYear(), 3, 17, 9, 30);
    registerTokenPlugin({
      metadata: {
        id: "token.event.date",
        name: "Event date",
        shortLabel: "date",
        description: 'When the event fired (which="fired") or when the message is sent (which="sent")',
        segmentName: "date",
        inputTypes: [EVENT_ENVELOPE_KIND],
        outputType: "value",
        args: {
          which: {
            default: "fired",
            description: '"fired" (when the event happened) or "sent" (now)'
          },
          format: {
            default: "l, F j, Y",
            description: "PHP-style date format string"
          }
        },
        example: fmtDateShort(SAMPLE_DATE2)
      },
      async resolve(entity, args, ctx) {
        const e = tokenEntityOf(entity, EVENT_ENVELOPE_KIND);
        const firedAt = e?.row.firedAt;
        const when = args.which === "sent" ? ctx.now : firedAt instanceof Date ? firedAt : ctx.now;
        return formatPhpDate(when, args.format ?? "l, F j, Y");
      },
      // Argument-dependent sample: a fixed example would contradict the
      // format the author asked for.
      sampleValue(args) {
        return formatPhpDate(SAMPLE_DATE2, args.format ?? "l, F j, Y");
      }
    });
  }
});

// server/plugins/tokens/plugins/session.ts
var init_session = __esm({
  "server/plugins/tokens/plugins/session.ts"() {
    "use strict";
    init_registry();
    init_types();
    registerTokenPlugin({
      metadata: {
        id: "token.session",
        name: "Sign-in session",
        description: "The IP and supplied User-Agent captured at a successful sign-in",
        // The notifier registry owns the named root. This is only its closed
        // kind descriptor, like other notifier-only record kinds.
        segmentName: "__session",
        inputTypes: [],
        outputType: "session",
        hiddenFromPicker: true,
        entityFields: ["ip", "userAgent"],
        defaultLeaf: "ip",
        sampleSets: [{
          id: "martian",
          label: "Martian",
          values: { ip: "198.51.100.42", userAgent: "Mozilla/5.0 (Example OS) ExampleBrowser/1.0" }
        }]
      },
      async resolve() {
        return null;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.session.ip",
        name: "Session IP address",
        description: "The normalized IP address used for this sign-in",
        segmentName: "ip",
        inputTypes: ["session"],
        outputType: "value",
        example: "198.51.100.42",
        defaultValue: "Not supplied"
      },
      async resolve(entity) {
        return String(tokenEntityOf(entity, "session")?.row.ip ?? "");
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.session.userAgent",
        name: "Session User-Agent",
        description: "The browser/device description supplied at this sign-in, without parsing or inference",
        segmentName: "user_agent",
        inputTypes: ["session"],
        outputType: "value",
        example: "Mozilla/5.0 (Example OS) ExampleBrowser/1.0",
        defaultValue: "Not supplied"
      },
      async resolve(entity) {
        const value = tokenEntityOf(entity, "session")?.row.userAgent;
        return typeof value === "string" ? value : "";
      }
    });
  }
});

// server/plugins/tokens/plugins/dispatch.ts
var DISPATCH_JOB_SAMPLE_SETS, DISPATCH_WORKER_STATUS_SAMPLE_SETS, DISPATCH_FORE_SAMPLE_SETS, DISPATCH_JOB_ENTITY_KIND, DISPATCH_WORKER_STATUS_ENTITY_KIND, DISPATCH_FORE_ENTITY_KIND, COMPONENT2;
var init_dispatch = __esm({
  "server/plugins/tokens/plugins/dispatch.ts"() {
    "use strict";
    init_schema3();
    init_schema();
    init_fore_schema();
    init_tokens2();
    init_worker();
    init_registry();
    init_types();
    DISPATCH_JOB_SAMPLE_SETS = [
      {
        id: "martian",
        label: "Martian",
        values: {
          title: "Regolith Collection \u2014 Sector 7",
          description: "Loading and hauling regolith from the Sector 7 extraction zone",
          // employer_id is a foreign key: against a real row the token renders
          // the employer's NAME, so the sample must be a name too.
          employer_id: "Olympus Mons Freight",
          status: "open",
          start_ymd: "2031-03-14",
          worker_count: "12",
          pay_rate: "45.00"
        }
      },
      {
        id: "historical",
        label: "Historical",
        values: {
          title: "Analytical Engine Shift \u2014 Menabrea Hall",
          description: "Operating and maintaining the analytical engine during scheduled computation sessions",
          employer_id: "Difference Engine Works",
          status: "open",
          start_ymd: "1843-12-10",
          worker_count: "6",
          pay_rate: "22.50"
        }
      },
      {
        id: "mythological",
        label: "Mythological",
        values: {
          title: "Voyage Crew \u2014 Ithaka Fleet",
          description: "Navigation and seamanship duties for the return fleet voyage",
          employer_id: "Ithaka Shipping Company",
          status: "in_progress",
          start_ymd: "1184-03-02",
          worker_count: "20",
          pay_rate: "18.00"
        }
      }
    ];
    DISPATCH_WORKER_STATUS_SAMPLE_SETS = [
      {
        id: "martian",
        label: "Martian",
        values: {
          worker_id: "SAMPLE-W001",
          status: "available",
          status_label: "Available",
          seniority_date: "January 1, 2028"
        }
      },
      {
        id: "historical",
        label: "Historical",
        values: {
          worker_id: "SAMPLE-W002",
          status: "not_available",
          status_label: "Not Available",
          seniority_date: "January 1, 1840"
        }
      },
      {
        id: "mythological",
        label: "Mythological",
        values: {
          worker_id: "SAMPLE-W003",
          status: "available",
          status_label: "Available",
          seniority_date: "January 1, 1180"
        }
      }
    ];
    DISPATCH_FORE_SAMPLE_SETS = [
      {
        id: "martian",
        label: "Martian",
        values: {
          job_id: "SAMPLE-J001",
          action: "added",
          action_label: "Added"
        }
      },
      {
        id: "historical",
        label: "Historical",
        values: {
          job_id: "SAMPLE-J002",
          action: "added",
          action_label: "Added"
        }
      },
      {
        id: "mythological",
        label: "Mythological",
        values: {
          job_id: "SAMPLE-J003",
          action: "removed",
          action_label: "Removed"
        }
      }
    ];
    DISPATCH_JOB_ENTITY_KIND = "dispatch_job";
    DISPATCH_WORKER_STATUS_ENTITY_KIND = "dispatch_worker_status";
    DISPATCH_FORE_ENTITY_KIND = "dispatch_fore";
    COMPONENT2 = "dispatch";
    registerTokenPlugin({
      metadata: {
        id: "token.dispatch_job",
        name: "Dispatch job",
        description: "Descriptor for the dispatch job entity kind",
        segmentName: "__dispatch_job",
        inputTypes: [],
        outputType: DISPATCH_JOB_ENTITY_KIND,
        entityTable: dispatchJobs,
        hiddenFromPicker: true,
        requiredComponent: COMPONENT2,
        defaultLeaf: "title",
        sampleSets: DISPATCH_JOB_SAMPLE_SETS,
        // A job has its own page.
        entityLocation: {
          tabEntity: "dispatch_job",
          idField: "id",
          defaultTab: "details"
        },
        // A dispatch job has no entity-scoped view policy: every page that
        // reads one is gated `admin` plus the dispatch component, with no
        // job id passed. Preview enforces exactly that gate — inventing a
        // per-job rule here would make preview disagree with the job pages.
        previewEntity: {
          gate: { scope: "route", policy: "admin" },
          async load(storage2, id) {
            const row = await storage2.dispatchJobs.get(id);
            if (!row) return null;
            return {
              entity: {
                kind: DISPATCH_JOB_ENTITY_KIND,
                row,
                table: dispatchJobs
              },
              label: `${row.title} \u2014 ${row.startYmd}`
            };
          }
        }
      },
      async resolve(entity, _args, ctx) {
        const e = tokenEntityOf(entity, DISPATCH_FORE_ENTITY_KIND);
        const jobId = e?.row.jobId;
        if (typeof jobId !== "string") return null;
        const row = await memo(ctx, `dispatch-job-row:${jobId}`, async () => {
          return await ctx.storage.dispatchJobs.get(jobId) ?? null;
        });
        if (!row) return null;
        const out = {
          kind: DISPATCH_JOB_ENTITY_KIND,
          row,
          table: dispatchJobs
        };
        return out;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.dispatch_fore.dispatch_job",
        name: "Dispatch job",
        description: "The dispatch job this foreperson record belongs to",
        segmentName: "dispatch_job",
        inputTypes: [DISPATCH_FORE_ENTITY_KIND],
        outputType: DISPATCH_JOB_ENTITY_KIND,
        entityTable: dispatchJobs,
        hiddenFromPicker: true,
        requiredComponent: "dispatch.fore"
      },
      async resolve(entity, _args, ctx) {
        const e = tokenEntityOf(entity, DISPATCH_FORE_ENTITY_KIND);
        const jobId = e?.row.jobId;
        if (typeof jobId !== "string") return null;
        const row = await memo(ctx, `dispatch-job-row:${jobId}`, async () => {
          return await ctx.storage.dispatchJobs.get(jobId) ?? null;
        });
        if (!row) return null;
        const out = {
          kind: DISPATCH_JOB_ENTITY_KIND,
          row,
          table: dispatchJobs
        };
        return out;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.dispatch_worker_status",
        name: "Dispatch worker status",
        description: "Descriptor for the dispatch worker availability entity kind",
        segmentName: "__dispatch_worker_status",
        inputTypes: [],
        outputType: DISPATCH_WORKER_STATUS_ENTITY_KIND,
        entityTable: workerDispatchStatus,
        // `status_label` is derived, not a column: the notifier merges it onto
        // the row from the event.
        entityFields: ["status_label"],
        // `{{dispatch}}` on its own means the availability's human label —
        // "Available", "Not available" — the phrase that names the row.
        defaultLeaf: "status_label",
        hiddenFromPicker: true,
        requiredComponent: COMPONENT2,
        sampleSets: DISPATCH_WORKER_STATUS_SAMPLE_SETS,
        // No page of its own: the worker's dispatch status tab is where the
        // row is shown, reached through the row's worker FK.
        entityLocation: {
          tabEntity: "worker",
          idField: "workerId",
          defaultTab: "dispatch-status"
        },
        // An availability row is read as a read of its WORKER (`worker.view`
        // on the worker id, plus the dispatch component) — the row has no
        // policy of its own, so the gate subject is the worker, not the row.
        previewEntity: {
          gate: { scope: "record", policy: "worker.view" },
          async load(storage2, id) {
            const [{ dispatchStatusLabel }, { createWorkerDispatchStatusStorage }] = await Promise.all([
              import("./dispatch-status-notifier-BHCI7UHK.js"),
              import("./worker-status-R3IRR6BR.js")
            ]);
            const row = await createWorkerDispatchStatusStorage().get(id);
            if (!row) return null;
            const workerName = await storage2.workers.getWorkerDisplayName(
              row.workerId
            );
            return {
              entity: {
                kind: DISPATCH_WORKER_STATUS_ENTITY_KIND,
                row: {
                  ...row,
                  statusLabel: dispatchStatusLabel(row.status)
                },
                table: workerDispatchStatus
              },
              label: `${workerName} \u2014 ${dispatchStatusLabel(row.status)}`,
              gateEntityId: row.workerId
            };
          }
        }
      },
      async resolve() {
        return null;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.dispatch_worker_status.worker",
        name: "Worker",
        description: "The worker this dispatch status belongs to",
        segmentName: "worker",
        inputTypes: [DISPATCH_WORKER_STATUS_ENTITY_KIND],
        outputType: "worker",
        entityTable: workers,
        entityFields: WORKER_EXTRA_FIELDS,
        defaultLeaf: WORKER_DEFAULT_LEAF,
        hiddenFromPicker: true,
        requiredComponent: COMPONENT2
      },
      async resolve(entity, _args, ctx) {
        const e = tokenEntityOf(entity, DISPATCH_WORKER_STATUS_ENTITY_KIND);
        const workerId = e?.row.workerId;
        if (typeof workerId !== "string") return null;
        const row = await memo(ctx, `worker-row-by-id:${workerId}`, async () => {
          return await ctx.storage.bulkTokens.getWorkerRowById(workerId) ?? null;
        });
        if (!row) return null;
        const out = { kind: "worker", row, table: workers };
        return out;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.dispatch_fore.worker",
        name: "Worker",
        description: "The worker named as foreperson",
        segmentName: "worker",
        inputTypes: [DISPATCH_FORE_ENTITY_KIND],
        outputType: "worker",
        entityTable: workers,
        entityFields: WORKER_EXTRA_FIELDS,
        defaultLeaf: WORKER_DEFAULT_LEAF,
        hiddenFromPicker: true,
        requiredComponent: "dispatch.fore"
      },
      async resolve(entity, _args, ctx) {
        const e = tokenEntityOf(entity, DISPATCH_FORE_ENTITY_KIND);
        const workerId = e?.row.workerId;
        if (typeof workerId !== "string") return null;
        const row = await memo(ctx, `worker-row-by-id:${workerId}`, async () => {
          return await ctx.storage.bulkTokens.getWorkerRowById(workerId) ?? null;
        });
        if (!row) return null;
        const out = { kind: "worker", row, table: workers };
        return out;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.dispatch_fore",
        name: "Dispatch foreperson",
        description: "Descriptor for the dispatch foreperson membership entity kind",
        segmentName: "__dispatch_fore",
        inputTypes: [],
        outputType: DISPATCH_FORE_ENTITY_KIND,
        entityTable: dispatchJobFore,
        // Derived extras, not columns: whoever builds a membership merges
        // these on (the notifier, from the event). The job's title and the
        // employer's name are NOT here — they belong to the job, and templates
        // reach them through it.
        entityFields: ["action", "action_label"],
        // `{{fore}}` on its own means what happened to the membership —
        // "Added"/"Removed" — the phrase that names the row (worker and job
        // are their own records, reached through relations).
        defaultLeaf: "action_label",
        hiddenFromPicker: true,
        requiredComponent: "dispatch.fore",
        sampleSets: DISPATCH_FORE_SAMPLE_SETS,
        // No page of its own: the job's foreperson tab lists the membership,
        // reached through the row's job FK.
        entityLocation: {
          tabEntity: "dispatch_job",
          idField: "jobId",
          defaultTab: "foreperson"
        },
        // A membership row is read as a read of the WORKER named as
        // foreperson (`worker.view` on the worker id, plus the fore
        // component).
        previewEntity: {
          gate: { scope: "record", policy: "worker.view" },
          async load(storage2, id) {
            const row = await storage2.dispatchJobFore.get(id);
            if (!row) return null;
            const [workerName, job] = await Promise.all([
              storage2.workers.getWorkerDisplayName(row.workerId),
              storage2.dispatchJobs.get(row.jobId)
            ]);
            return {
              entity: {
                kind: DISPATCH_FORE_ENTITY_KIND,
                row: {
                  ...row,
                  // The membership exists, so the event it stands for is the
                  // one that added it — the same wording the picker has
                  // always shown for a record that is currently in place.
                  action: "added",
                  actionLabel: "Added"
                },
                table: dispatchJobFore
              },
              label: [workerName, job?.title || "Untitled job"].filter(Boolean).join(" \u2014 "),
              gateEntityId: row.workerId
            };
          }
        }
      },
      async resolve() {
        return null;
      }
    });
  }
});

// server/plugins/tokens/plugins/edls-worker.ts
function relation(segment, from, to, opts = {}) {
  registerTokenPlugin({
    metadata: {
      id: `token.${from}.${segment}`,
      name: segment === "employer" ? "Sheet employer" : segment,
      description: `The notification recipient's ${segment}`,
      segmentName: segment,
      inputTypes: [from],
      outputType: to,
      requiredComponent: "edls",
      ...opts
    },
    async resolve(entity) {
      const value = tokenEntityOf(entity, from)?.row[segment];
      return value && typeof value === "object" ? { kind: to, row: value, ...opts.entityTable ? { table: opts.entityTable } : {} } : null;
    }
  });
}
var personas;
var init_edls_worker = __esm({
  "server/plugins/tokens/plugins/edls-worker.ts"() {
    "use strict";
    init_registry();
    init_types();
    init_schema3();
    init_edls_worker_assignment();
    init_date();
    personas = [
      { id: "martian", label: "Martian", date: "2031-03-14", employer: "Olympus Mons Freight", crew: "Sector 7 Regolith Crew" },
      { id: "historical", label: "Historical", date: "1843-12-10", employer: "Difference Engine Works", crew: "Analytical Shift" },
      { id: "mythological", label: "Mythological", date: "1184-03-02", employer: "Ithaka Shipping Company", crew: "Fleet Navigation Crew" }
    ];
    registerTokenPlugin({
      metadata: {
        id: "token.edls_notification",
        name: "EDLS worker notification",
        description: "Recipient-scoped EDLS notification context",
        segmentName: "__edls_notification",
        inputTypes: [],
        outputType: "edls",
        hiddenFromPicker: true,
        requiredComponent: "edls",
        entityFields: ["date"],
        sampleSets: personas.map((p) => ({
          id: p.id,
          label: p.label,
          values: { date: formatYmd(p.date, "weekday-long") }
        }))
      },
      async resolve() {
        return null;
      }
    });
    relation("worker", "edls", "edls_worker", { entityFields: ["id"] });
    relation("employer", "edls", "employer", { defaultLeaf: "name", entityTable: employers });
    relation("schedule", "edls_worker", "edls_worker_schedule", {
      defaultLeaf: "url",
      entityFields: ["url"],
      sampleSets: personas.map((p) => ({
        id: p.id,
        label: p.label,
        values: { url: `https://example.invalid/edls-sched/sample-${p.id}` }
      }))
    });
    relation("assignment", "edls_worker", "edls_worker_assignment", {
      defaultLeaf: "render_sms",
      entityFields: ["render_sms"],
      sampleSets: personas.map((p) => ({
        id: p.id,
        label: p.label,
        values: { render_sms: renderWorkerAssignmentSms({
          ymd: p.date,
          sheetStatus: "lock",
          sheetTitle: "SAMPLE-204",
          crewTitle: p.crew,
          startTime: "08:30",
          location: "Sample check-in desk",
          facility: { name: "Sample Exhibition Hall" },
          jobGroup: { name: p.crew },
          showStatus: { name: "Confirmed" },
          department: { name: "Sample Operations" },
          task: { name: "Setup" },
          classification: { name: "Sample Rigger", code: "RIG" },
          accepted: null,
          data: null,
          revision: 2,
          updatedAt: `${p.date}T12:00:00.000Z`
        }) }
      }))
    });
    for (const [segment, kind, label] of [
      ["url", "edls_worker_schedule", "Worker schedule URL"],
      ["render_sms", "edls_worker_assignment", "Assignment (SMS)"],
      ["date", "edls", "Triggering sheet date"]
    ]) {
      registerTokenPlugin({
        metadata: {
          id: `token.${kind}.${segment}`,
          name: label,
          description: label,
          segmentName: segment,
          inputTypes: [kind],
          outputType: "value",
          requiredComponent: "edls"
        },
        async resolve(entity) {
          const value = tokenEntityOf(entity, kind)?.row[segment];
          return typeof value === "string" ? value : null;
        },
        sampleValue: () => segment === "date" ? "Friday, March 14, 2031" : ""
      });
    }
  }
});

// server/plugins/tokens/plugins/edls.ts
var EDLS_SHEET_ENTITY_KIND, EDLS_SHEET_SAMPLE_SETS;
var init_edls = __esm({
  "server/plugins/tokens/plugins/edls.ts"() {
    "use strict";
    init_schema2();
    init_registry();
    init_edls_worker();
    EDLS_SHEET_ENTITY_KIND = "edls_sheet";
    EDLS_SHEET_SAMPLE_SETS = [
      {
        id: "martian",
        label: "Martian",
        values: {
          title: "Sector 7 Regolith Operations",
          display_title: "Sector 7 Regolith Operations",
          status: "lock",
          status_label: "Locked",
          ymd: "2031-03-14",
          ymd_display: "2031-03-14",
          worker_count: "12"
        }
      },
      {
        id: "historical",
        label: "Historical",
        values: {
          title: "Menabrea Hall Analytical Shift",
          display_title: "Menabrea Hall Analytical Shift",
          status: "request",
          status_label: "Request",
          ymd: "1843-12-10",
          ymd_display: "1843-12-10",
          worker_count: "6"
        }
      },
      {
        id: "mythological",
        label: "Mythological",
        values: {
          title: "Ithaka Fleet Navigation Crew",
          display_title: "Ithaka Fleet Navigation Crew",
          status: "draft",
          status_label: "Draft",
          ymd: "1184-03-02",
          ymd_display: "1184-03-02",
          worker_count: "20"
        }
      }
    ];
    registerTokenPlugin({
      metadata: {
        id: "token.edls_sheet",
        name: "EDLS sheet",
        description: "Descriptor for the EDLS sheet entity kind",
        segmentName: "__edls_sheet",
        inputTypes: [],
        outputType: EDLS_SHEET_ENTITY_KIND,
        entityTable: edlsSheets,
        // Derived extras, not columns — each one a presentation of the sheet's
        // OWN data: the status label ("Locked", not "lock"), the legacy display
        // name (title, else "Sheet <id-prefix>"), and the date exactly as stored.
        // Every surface that builds a sheet composes them with the same helpers,
        // so a preview renders what delivery renders.
        entityFields: ["status_label", "display_title", "ymd_display"],
        // `{{sheet}}` on its own means the sheet's display title — the same
        // composed phrase the picker and the notifier use to name a sheet.
        defaultLeaf: "display_title",
        hiddenFromPicker: true,
        requiredComponent: "edls",
        sampleSets: EDLS_SHEET_SAMPLE_SETS,
        // A sheet has its own page.
        entityLocation: {
          tabEntity: "edls_sheet",
          idField: "id",
          defaultTab: "details"
        },
        // A sheet has its own entity-scoped view policy, which is what the
        // sheet page reads it behind; preview runs it per sheet.
        previewEntity: {
          gate: { scope: "record", policy: "edls.sheet.view" },
          async load(storage2, id) {
            const { edlsStatusLabel, edlsSheetDisplayTitle, edlsYmdDisplay } = await import("./edls-sheet-status-notifier-VDTUWKVK.js");
            const row = await storage2.edlsSheets.get(id);
            if (!row) return null;
            const displayTitle = edlsSheetDisplayTitle(row.id, row.title);
            return {
              entity: {
                kind: EDLS_SHEET_ENTITY_KIND,
                row: {
                  ...row,
                  display_title: displayTitle,
                  status_label: edlsStatusLabel(row.status),
                  ymd_display: edlsYmdDisplay(row.ymd),
                  worker_count: String(row.workerCount)
                },
                table: edlsSheets
              },
              label: displayTitle
            };
          }
        }
      },
      async resolve() {
        return null;
      }
    });
  }
});

// server/plugins/tokens/index.ts
function registerTokenKind() {
  if (kindRegistered) return;
  registerPluginKind({
    kind: "token",
    registry: tokenPluginRegistry,
    label: "Tokens",
    description: 'Chained template tokens ({{worker.field(name="job_title")}}, {{contact.address.field(name="street")}}) resolved per recipient when messages are rendered.',
    // Token authoring surfaces (bulk messages) are gated by bulk.edit;
    // the kind itself carries the same policy for manifest visibility.
    requiredPolicy: "bulk.edit",
    sortEntries: (a, b) => a.id.localeCompare(b.id)
  });
  kindRegistered = true;
}
function initializeTokenPluginSystem() {
  registerTokenKind();
  const optionsTokens = registerOptionsTokens();
  const entityRelationTokens = registerEntityRelationTokens();
  const entityLocationKinds = validateTokenEntityLocations();
  const entityPathTokens = registerEntityPathTokens();
  const previewEntityKinds = validateTokenPreviewEntities();
  const sampleSetKinds = validateTokenSampleSets();
  logger.info("Token plugins registered", {
    service: "tokens",
    plugins: tokenPluginRegistry.listIds(),
    previewEntityKinds,
    sampleSetKinds,
    optionsTokens,
    entityRelationTokens,
    entityLocationKinds,
    entityPathTokens
  });
}
var kindRegistered;
var init_tokens3 = __esm({
  "server/plugins/tokens/index.ts"() {
    init_logger();
    init_kinds();
    init_registry();
    init_preview_entities();
    init_sample_sets();
    init_options();
    init_entity_relations();
    init_entity_paths();
    init_entity_location();
    init_types();
    init_preview_roots();
    init_preview_entities();
    init_sample_sets();
    init_registry();
    init_evaluate();
    init_context_roots();
    init_contexts();
    init_root_coverage();
    init_entity_location();
    init_tree();
    init_field();
    init_contact();
    init_worker();
    init_employer();
    init_employer_contact();
    init_trust_provider();
    init_system();
    init_address();
    init_bulk_participant();
    init_event();
    init_session();
    init_sitespecific_t631_interview();
    init_dispatch();
    init_edls();
    init_grievance();
    init_compliance();
    kindRegistered = false;
  }
});

export {
  listTokenTreeRoots,
  tokenTypesReachableFrom,
  expandTokenType,
  searchTokenTree,
  EMPLOYER_ROOT_NAME,
  init_employer,
  EMPLOYER_CONTACT_ENTITY_KIND,
  EMPLOYER_CONTACT_ROOT_NAME,
  init_employer_contact,
  PROVIDER_CONTACT_ENTITY_KIND,
  PROVIDER_CONTACT_ROOT_NAME,
  init_trust_provider,
  SYSTEM_ROOT_NAME,
  init_system,
  BULK_PARTICIPANT_ENTITY_KIND,
  BULK_PARTICIPANT_ROOT_NAME,
  composeBulkParticipantEntity,
  init_bulk_participant,
  EVENT_ROOT_NAME,
  init_event,
  initializeTokenPluginSystem,
  init_tokens3 as init_tokens
};
