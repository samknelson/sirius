import {
  getTableColumnInfo,
  getTableConstraintInfo,
  getTableIndexInfo,
  init_storage,
  init_utils,
  storage,
  tableExists
} from "./chunk-ENP6X6TC.js";
import {
  getComponentById,
  init_components
} from "./chunk-3FHWSXAG.js";
import {
  init_schema11 as init_schema,
  schema_exports
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/component-schema-push.ts
import { PgDialect } from "drizzle-orm/pg-core";
import { is, SQL } from "drizzle-orm";
function formatDriftMessage(reports) {
  const lines = ["Schema drift detected:"];
  for (const r of reports) {
    lines.push(`  Table ${r.tableName}:`);
    lines.push(
      `    - missing columns: ${r.missingColumns.length ? r.missingColumns.join(", ") : "(none)"}`
    );
    lines.push(
      `    - extra columns: ${r.extraColumns.length ? r.extraColumns.join(", ") : "(none)"}`
    );
    lines.push(
      `    - type mismatches: ${r.typeMismatches.length ? r.typeMismatches.join("; ") : "(none)"}`
    );
    lines.push(
      `    - missing constraints: ${r.missingConstraints.length ? r.missingConstraints.join("; ") : "(none)"}`
    );
    lines.push(
      `    - missing indexes: ${r.missingIndexes.length ? r.missingIndexes.join("; ") : "(none)"}`
    );
  }
  return lines.join("\n");
}
async function pushComponentSchema(componentId) {
  const component = getComponentById(componentId);
  if (!component) {
    throw new Error(`Component not found: ${componentId}`);
  }
  if (!component.managesSchema || !component.schemaManifest) {
    throw new Error(`Component ${componentId} does not manage a schema`);
  }
  let schemaModule;
  try {
    schemaModule = await loadSchemaModule(component.schemaManifest.schemaPath);
  } catch {
    schemaModule = schema_exports;
  }
  const enumsInModule = collectPgEnums(schemaModule);
  const enumsInMain = collectPgEnums(schema_exports);
  const allEnums = new Map([...enumsInMain, ...enumsInModule]);
  const emittedEnumTypes = /* @__PURE__ */ new Set();
  const driftReports = [];
  const resolvedTables = [];
  for (const tableName of component.schemaManifest.tables) {
    let tableSchema = findTableInModule(schemaModule, tableName);
    if (!tableSchema) {
      tableSchema = findTableInModule(schema_exports, tableName);
    }
    if (!tableSchema) {
      throw new Error(`Table ${tableName} not found in schema module`);
    }
    resolvedTables.push({ tableName, tableSchema });
  }
  const orderedTables = sortTablesByDependencies(resolvedTables, componentId);
  for (const { tableName, tableSchema } of orderedTables) {
    const exists = await tableExists(tableName);
    if (!exists) {
      const statements = generateCreateStatements(tableSchema, tableName, allEnums, emittedEnumTypes);
      for (const stmt of statements) {
        if (stmt.kind === "create_type" && stmt.key) {
          if (emittedEnumTypes.has(stmt.key)) continue;
          emittedEnumTypes.add(stmt.key);
        }
        console.log(`[component-schema-push] ${stmt.kind} for ${tableName}`);
        await storage.rawSql.execute(stmt.sql);
      }
      console.log(`Table ${tableName} created successfully.`);
    } else {
      const report = await detectSchemaDrift(tableSchema, tableName);
      if (report.missingColumns.length || report.typeMismatches.length || report.missingConstraints.length || report.missingIndexes.length) {
        driftReports.push(report);
      } else {
        console.log(`Table ${tableName} already exists and matches schema.`);
      }
    }
  }
  if (driftReports.length > 0) {
    throw new ComponentSchemaDriftError(driftReports);
  }
  await storage.rawSql.execute(`DO $$ BEGIN
    IF to_regprocedure('install_configuration_revision_triggers()') IS NOT NULL THEN
      PERFORM install_configuration_revision_triggers();
    END IF;
  END $$`);
}
async function loadSchemaModule(schemaPath) {
  const { packageSchemaLoaders } = await import("./package-schemas-GTEK3XCC.js");
  if (packageSchemaLoaders[schemaPath]) return packageSchemaLoaders[schemaPath]();
  const relativePath = schemaPath.replace(/^\.\//, "");
  const moduleUrl = new URL(`../../${relativePath}`, import.meta.url);
  return await import(moduleUrl.href);
}
function getSym(obj, description) {
  return Object.getOwnPropertySymbols(obj).find((s) => s.description === description);
}
function getTableName(table) {
  const sym = getSym(table, NAME_SYM);
  return sym ? table[sym] : null;
}
function findTableInModule(module, tableName) {
  for (const value of Object.values(module)) {
    if (value && typeof value === "object") {
      if (getTableName(value) === tableName) {
        return value;
      }
    }
  }
  return null;
}
function getTableColumns(tableSchema) {
  const sym = getSym(tableSchema, COLUMNS_SYM);
  return sym ? tableSchema[sym] : {};
}
function getInlineForeignKeys(tableSchema) {
  const sym = getSym(tableSchema, INLINE_FKS_SYM);
  return sym ? tableSchema[sym] ?? [] : [];
}
function getForeignKeyTargetTables(tableSchema, tableName) {
  const targets = /* @__PURE__ */ new Set();
  const addTarget = (fk) => {
    const ref = fk.reference();
    const foreignTableName = getTableName(ref.foreignTable);
    if (foreignTableName && foreignTableName !== tableName) {
      targets.add(foreignTableName);
    }
  };
  for (const fk of getInlineForeignKeys(tableSchema)) {
    addTarget(fk);
  }
  const ebSym = getSym(tableSchema, EXTRA_CONFIG_BUILDER_SYM);
  const ecSym = getSym(tableSchema, EXTRA_CONFIG_COLS_SYM);
  if (ebSym && typeof tableSchema[ebSym] === "function") {
    const ecCols = ecSym ? tableSchema[ecSym] : getTableColumns(tableSchema);
    const cfg = tableSchema[ebSym](ecCols);
    const items = Array.isArray(cfg) ? cfg : Object.values(cfg ?? {});
    for (const item of items) {
      if (item && item.constructor?.name === "ForeignKeyBuilder") {
        addTarget(item.build(tableSchema));
      }
    }
  }
  return targets;
}
function sortTablesByDependencies(tables, componentId) {
  const inManifest = new Map(tables.map((t) => [t.tableName, t]));
  const deps = /* @__PURE__ */ new Map();
  for (const t of tables) {
    const targets = getForeignKeyTargetTables(t.tableSchema, t.tableName);
    const intra = /* @__PURE__ */ new Set();
    for (const target of targets) {
      if (inManifest.has(target)) intra.add(target);
    }
    deps.set(t.tableName, intra);
  }
  const ordered = [];
  const placed = /* @__PURE__ */ new Set();
  const remaining = [...tables];
  while (remaining.length > 0) {
    const readyIndex = remaining.findIndex(
      (t) => [...deps.get(t.tableName)].every((d) => placed.has(d))
    );
    if (readyIndex === -1) {
      const cycle = remaining.map((t) => `${t.tableName} -> [${[...deps.get(t.tableName)].filter((d) => !placed.has(d)).join(", ")}]`).join("; ");
      throw new Error(
        `[component-schema-push] Circular foreign-key dependency among tables of component "${componentId}": ${cycle}. Table creation order cannot satisfy these FKs; restructure the schema or add the FK via a component migration.`
      );
    }
    const [next] = remaining.splice(readyIndex, 1);
    placed.add(next.tableName);
    ordered.push(next);
  }
  return ordered;
}
function collectPgEnums(module) {
  const result = /* @__PURE__ */ new Map();
  for (const value of Object.values(module)) {
    if (value && typeof value === "function") {
      const v = value;
      if (typeof v.enumName === "string" && Array.isArray(v.enumValues)) {
        result.set(v.enumName, v.enumValues);
      }
    }
  }
  return result;
}
function generateCreateStatements(tableSchema, tableName, allEnums, alreadyEmittedEnums = /* @__PURE__ */ new Set()) {
  const out = [];
  const columns = getTableColumns(tableSchema);
  const columnDefs = [];
  const tableConstraints = [];
  const postStatements = [];
  const enumsNeeded = /* @__PURE__ */ new Set();
  for (const [colKey, col] of Object.entries(columns)) {
    const fragment = buildColumnFragment(col, colKey, tableName, enumsNeeded);
    columnDefs.push(fragment.def);
    if (fragment.uniqueConstraint) {
      tableConstraints.push(fragment.uniqueConstraint);
    }
  }
  for (const fk of getInlineForeignKeys(tableSchema)) {
    tableConstraints.push(renderForeignKey(fk, tableName));
  }
  const ebSym = getSym(tableSchema, EXTRA_CONFIG_BUILDER_SYM);
  const ecSym = getSym(tableSchema, EXTRA_CONFIG_COLS_SYM);
  if (ebSym && typeof tableSchema[ebSym] === "function") {
    const ecCols = ecSym ? tableSchema[ecSym] : columns;
    const cfg = tableSchema[ebSym](ecCols);
    const items = Array.isArray(cfg) ? cfg : Object.values(cfg ?? {});
    for (const item of items) {
      if (!item) continue;
      const ctor = item.constructor?.name;
      switch (ctor) {
        case "UniqueConstraintBuilder": {
          const cols = (item.columns ?? []).map((c) => `"${c.name}"`).join(", ");
          const name = item.name ?? `${tableName}_unique`;
          let stmt = `CONSTRAINT "${name}" UNIQUE`;
          if (item.nullsNotDistinctConfig) stmt += " NULLS NOT DISTINCT";
          stmt += ` (${cols})`;
          tableConstraints.push(stmt);
          break;
        }
        case "PrimaryKeyBuilder": {
          const cols = (item.columns ?? []).map((c) => `"${c.name}"`).join(", ");
          const name = item.name ?? `${tableName}_pk`;
          tableConstraints.push(`CONSTRAINT "${name}" PRIMARY KEY (${cols})`);
          break;
        }
        case "ForeignKeyBuilder": {
          const built = item.build(tableSchema);
          tableConstraints.push(renderForeignKey(built, tableName));
          break;
        }
        case "CheckBuilder": {
          const expr = renderSql(item.value, `check ${item.name} on ${tableName}`);
          tableConstraints.push(`CONSTRAINT "${item.name}" CHECK (${expr})`);
          break;
        }
        case "IndexBuilder":
        case "UniqueIndexBuilder": {
          postStatements.push({ kind: "create_index", sql: renderIndex(item, tableName) });
          break;
        }
        default:
          throw new Error(
            `[component-schema-push] Unrecognized extra-config builder "${ctor}" on table ${tableName}. Please add support for it in component-schema-push.ts.`
          );
      }
    }
  }
  for (const enumName of enumsNeeded) {
    if (alreadyEmittedEnums.has(enumName)) continue;
    const values = allEnums.get(enumName);
    if (!values) {
      throw new Error(
        `[component-schema-push] Column on table ${tableName} references pgEnum "${enumName}" which was not found in the schema module.`
      );
    }
    out.push({
      kind: "create_type",
      key: enumName,
      sql: renderCreateEnumType(enumName, values)
    });
  }
  const allDefs = [...columnDefs, ...tableConstraints];
  out.push({
    kind: "create_table",
    sql: `CREATE TABLE IF NOT EXISTS "${tableName}" (
  ${allDefs.join(",\n  ")}
)`
  });
  out.push(...postStatements);
  return out;
}
function buildColumnFragment(col, colKey, tableName, enumsNeeded) {
  const colDbName = col.name || colKey;
  const sqlType = resolveSqlType(col, tableName, colKey);
  collectEnumsFromColumn(col, enumsNeeded);
  let colDef = `"${colDbName}" ${sqlType}`;
  if (col.primary) {
    colDef += " PRIMARY KEY";
  }
  if (col.notNull) {
    colDef += " NOT NULL";
  }
  if (col.hasDefault && col.default !== void 0) {
    const defaultVal = formatDefault(col.default, tableName, colKey, sqlType);
    colDef += ` DEFAULT ${defaultVal}`;
  }
  let uniqueConstraint;
  if (col.isUnique) {
    const ucName = col.uniqueName || `${tableName}_${colDbName}_unique`;
    uniqueConstraint = `CONSTRAINT "${ucName}" UNIQUE ("${colDbName}")`;
  }
  return { def: colDef, uniqueConstraint, colDbName };
}
function resolveSqlType(col, tableName, colKey) {
  if (col.columnType === "PgArray" && col.baseColumn) {
    return `${resolveSqlType(col.baseColumn, tableName, colKey)}[]`;
  }
  if (typeof col.getSQLType === "function") {
    const t = col.getSQLType();
    if (typeof t === "string" && t.length > 0) return t;
  }
  throw new Error(
    `[component-schema-push] Cannot determine SQL type for column "${colKey}" on table ${tableName} (columnType=${col.columnType}). Add support for this Drizzle column type to component-schema-push.ts.`
  );
}
function renderForeignKey(fk, tableName) {
  const ref = fk.reference();
  const cols = ref.columns.map((c) => `"${c.name}"`).join(", ");
  const foreignTableName = getTableName(ref.foreignTable);
  if (!foreignTableName) {
    throw new Error(`[component-schema-push] Foreign key on table ${tableName} references a table with no name`);
  }
  const foreignCols = ref.foreignColumns.map((c) => `"${c.name}"`).join(", ");
  const name = fk.name ?? ref.name;
  let stmt = "";
  if (name) stmt += `CONSTRAINT "${name}" `;
  stmt += `FOREIGN KEY (${cols}) REFERENCES "${foreignTableName}" (${foreignCols})`;
  if (fk.onDelete) stmt += ` ON DELETE ${fk.onDelete.toUpperCase()}`;
  if (fk.onUpdate) stmt += ` ON UPDATE ${fk.onUpdate.toUpperCase()}`;
  return stmt;
}
function renderIndex(builder, tableName) {
  const cfg = builder.config;
  if (!cfg) {
    throw new Error(`[component-schema-push] Index builder on table ${tableName} has no config`);
  }
  const cols = (cfg.columns ?? []).map((c) => {
    if (c?.name) return `"${c.name}"`;
    if (is(c, SQL)) return renderSql(c, `index column on ${tableName}`);
    throw new Error(`[component-schema-push] Unsupported index column expression on ${tableName}`);
  }).join(", ");
  const unique = cfg.unique ? "UNIQUE " : "";
  let stmt = `CREATE ${unique}INDEX IF NOT EXISTS "${cfg.name}" ON "${tableName}"`;
  if (cfg.method && cfg.method !== "btree") stmt += ` USING ${cfg.method}`;
  stmt += ` (${cols})`;
  if (cfg.where) {
    stmt += ` WHERE ${renderSql(cfg.where, `index WHERE on ${tableName}`)}`;
  }
  return stmt;
}
function collectEnumsFromColumn(col, enumsNeeded) {
  if (!col) return;
  if (col.columnType === "PgEnumColumn" && col.enum?.enumName) {
    enumsNeeded.add(col.enum.enumName);
  }
  if (col.baseColumn) {
    collectEnumsFromColumn(col.baseColumn, enumsNeeded);
  }
}
function renderSql(value, context) {
  if (!is(value, SQL)) {
    throw new Error(`[component-schema-push] Expected a Drizzle SQL expression for ${context}`);
  }
  const q = dialect.sqlToQuery(value);
  if (!q.params || q.params.length === 0) return q.sql;
  let out = q.sql;
  for (let i = q.params.length - 1; i >= 0; i--) {
    const literal = sqlLiteral(q.params[i], `${context} param $${i + 1}`);
    out = out.replace(new RegExp(`\\$${i + 1}\\b`, "g"), () => literal);
  }
  return out;
}
function sqlLiteral(v, context) {
  if (v === null || v === void 0) return "NULL";
  if (typeof v === "string") return `'${v.replace(/'/g, "''")}'`;
  if (typeof v === "number" || typeof v === "bigint") return String(v);
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (v instanceof Date) return `'${v.toISOString()}'`;
  throw new Error(
    `[component-schema-push] Unsupported parameter type ${typeof v} for ${context}; inline a primitive literal in your sql\`...\` expression instead.`
  );
}
function renderCreateEnumType(name, values) {
  const list = values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ");
  return `DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = '${name}') THEN
    CREATE TYPE "${name}" AS ENUM (${list});
  END IF;
END $$`;
}
function formatDefault(defaultValue, tableName, colKey, sqlType) {
  if (is(defaultValue, SQL)) {
    return renderSql(defaultValue, `default of ${tableName}.${colKey}`);
  }
  if (defaultValue !== null && (sqlType === "json" || sqlType === "jsonb")) {
    return `'${JSON.stringify(defaultValue).replace(/'/g, "''")}'::${sqlType}`;
  }
  if (typeof defaultValue === "string") {
    return `'${defaultValue.replace(/'/g, "''")}'`;
  }
  if (typeof defaultValue === "number" || typeof defaultValue === "boolean") {
    return String(defaultValue);
  }
  if (defaultValue === null) {
    return "NULL";
  }
  if (Array.isArray(defaultValue)) {
    if (defaultValue.length === 0) return "ARRAY[]::text[]";
    const items = defaultValue.map((v) => {
      if (typeof v === "string") return `'${v.replace(/'/g, "''")}'`;
      if (typeof v === "number" || typeof v === "boolean") return String(v);
      throw new Error(
        `[component-schema-push] Unsupported array default element on ${tableName}.${colKey}`
      );
    }).join(", ");
    return `ARRAY[${items}]`;
  }
  throw new Error(
    `[component-schema-push] Unsupported default value shape on ${tableName}.${colKey} (type=${typeof defaultValue}). Add support for it in component-schema-push.ts.`
  );
}
function normalizeExpectedType(sqlType) {
  const lower = sqlType.toLowerCase();
  const base = lower.replace(/\([^)]*\)/g, "").trim();
  return base.replace(/\s+/g, " ");
}
function dbTypeMatches(expected, actualDataType, actualUdt) {
  const exp = normalizeExpectedType(expected);
  if (exp.endsWith("[]")) {
    if (actualDataType.toLowerCase() !== "array") return false;
    const expBase = exp.slice(0, -2).trim();
    const aliases2 = PG_TYPE_ALIASES[expBase] ?? [expBase];
    const udt = actualUdt.toLowerCase().replace(/^_/, "");
    return aliases2.some((a) => a === actualDataType.toLowerCase() || a === udt);
  }
  if (actualDataType.toLowerCase() === "user-defined") {
    return exp === actualUdt.toLowerCase();
  }
  const aliases = PG_TYPE_ALIASES[exp] ?? [exp];
  const actualLower = actualDataType.toLowerCase();
  const udtLower = actualUdt.toLowerCase();
  return aliases.includes(actualLower) || aliases.includes(udtLower);
}
async function detectSchemaDrift(tableSchema, tableName) {
  const expectedCols = getTableColumns(tableSchema);
  const actualCols = await getTableColumnInfo(tableName);
  const actualByName = new Map(actualCols.map((c) => [c.name, c]));
  const missingColumns = [];
  const typeMismatches = [];
  const expectedColNames = /* @__PURE__ */ new Set();
  for (const [key, col] of Object.entries(expectedCols)) {
    const dbName = col.name || key;
    expectedColNames.add(dbName);
    const actual = actualByName.get(dbName);
    if (!actual) {
      missingColumns.push(dbName);
      continue;
    }
    const expectedType = resolveSqlType(col, tableName, key);
    if (!dbTypeMatches(expectedType, actual.dataType, actual.udtName)) {
      typeMismatches.push(`${dbName} expected ${expectedType}, found ${actual.dataType}`);
    }
  }
  const extraColumns = [];
  for (const actual of actualCols) {
    if (!expectedColNames.has(actual.name)) extraColumns.push(actual.name);
  }
  const expectedFks = [];
  const expectedUniques = [];
  const expectedCheckNames = /* @__PURE__ */ new Set();
  const expectedPks = [];
  for (const fk of getInlineForeignKeys(tableSchema)) {
    const ref = fk.reference();
    const ftName = getTableName(ref.foreignTable);
    if (!ftName) continue;
    expectedFks.push({
      cols: ref.columns.map((c) => c.name),
      ftable: ftName,
      fcols: ref.foreignColumns.map((c) => c.name),
      name: fk.name ?? ref.name,
      onDelete: fk.onDelete,
      onUpdate: fk.onUpdate
    });
  }
  const ebSym = getSym(tableSchema, EXTRA_CONFIG_BUILDER_SYM);
  const ecSym = getSym(tableSchema, EXTRA_CONFIG_COLS_SYM);
  if (ebSym && typeof tableSchema[ebSym] === "function") {
    const ecCols = ecSym ? tableSchema[ecSym] : expectedCols;
    const cfg = tableSchema[ebSym](ecCols);
    const items = Array.isArray(cfg) ? cfg : Object.values(cfg ?? {});
    for (const item of items) {
      const ctor = item?.constructor?.name;
      if (ctor === "UniqueConstraintBuilder") {
        expectedUniques.push({
          cols: (item.columns ?? []).map((c) => c.name),
          name: item.name
        });
      } else if (ctor === "PrimaryKeyBuilder") {
        expectedPks.push({
          cols: (item.columns ?? []).map((c) => c.name),
          name: item.name
        });
      } else if (ctor === "ForeignKeyBuilder") {
        const built = item.build(tableSchema);
        const ref = built.reference();
        const ftName = getTableName(ref.foreignTable);
        if (ftName) {
          expectedFks.push({
            cols: ref.columns.map((c) => c.name),
            ftable: ftName,
            fcols: ref.foreignColumns.map((c) => c.name),
            name: built.name ?? ref.name,
            onDelete: built.onDelete,
            onUpdate: built.onUpdate
          });
        }
      } else if (ctor === "CheckBuilder") {
        if (item.name) expectedCheckNames.add(item.name);
      } else if (ctor === "IndexBuilder" || ctor === "UniqueIndexBuilder") {
      } else {
        throw new Error(
          `[component-schema-push] Unrecognized extra-config builder "${ctor}" on table ${tableName} during drift check. Please add support for it in component-schema-push.ts.`
        );
      }
    }
  }
  for (const [key, col] of Object.entries(expectedCols)) {
    if (col.isUnique) {
      const dbName = col.name || key;
      expectedUniques.push({ cols: [dbName], name: col.uniqueName });
    }
    if (col.primary) {
      const dbName = col.name || key;
      expectedPks.push({ cols: [dbName] });
    }
  }
  const actualConstraints = await getTableConstraintInfo(tableName);
  const actualFks = actualConstraints.filter((c) => c.type === "f");
  const actualUniques = actualConstraints.filter((c) => c.type === "u");
  const actualNamedConstraints = new Set(actualConstraints.map((c) => c.name));
  const stripSchema = (t) => t.replace(/^"?public"?\./, "").replace(/^"|"$/g, "");
  const sigFk = (cols, ftable, fcols) => `${cols.join(",")}->${stripSchema(ftable)}(${fcols.join(",")})`;
  const actualFkBySig = new Map(
    actualFks.map((c) => [sigFk(c.columns, c.foreignTable ?? "", c.foreignColumns), c])
  );
  const actualUniqueSigs = new Set(actualUniques.map((c) => c.columns.slice().sort().join(",")));
  const parseFkActions = (def) => {
    const onDel = /ON DELETE\s+([A-Z ]+?)(?:\s+ON UPDATE|\s*$)/i.exec(def);
    const onUpd = /ON UPDATE\s+([A-Z ]+?)(?:\s+ON DELETE|\s*$)/i.exec(def);
    return {
      onDelete: (onDel?.[1] ?? "NO ACTION").trim().toUpperCase(),
      onUpdate: (onUpd?.[1] ?? "NO ACTION").trim().toUpperCase()
    };
  };
  const normAction = (a) => (a ?? "no action").trim().toUpperCase().replace(/_/g, " ");
  const missingConstraints = [];
  for (const fk of expectedFks) {
    const sig = sigFk(fk.cols, fk.ftable, fk.fcols);
    const actual = actualFkBySig.get(sig);
    if (!actual) {
      if (!await tableExists(fk.ftable)) continue;
      missingConstraints.push(
        `FK ${fk.name ?? "(unnamed)"}: ${fk.cols.join(",")} -> ${fk.ftable}(${fk.fcols.join(",")})`
      );
      continue;
    }
    const expectedDel = normAction(fk.onDelete);
    const expectedUpd = normAction(fk.onUpdate);
    const actualActions = parseFkActions(actual.definition);
    if (expectedDel !== actualActions.onDelete) {
      missingConstraints.push(
        `FK ${actual.name} action mismatch: expected ON DELETE ${expectedDel}, found ${actualActions.onDelete}`
      );
    }
    if (expectedUpd !== actualActions.onUpdate) {
      missingConstraints.push(
        `FK ${actual.name} action mismatch: expected ON UPDATE ${expectedUpd}, found ${actualActions.onUpdate}`
      );
    }
  }
  for (const uq of expectedUniques) {
    if (!actualUniqueSigs.has(uq.cols.slice().sort().join(","))) {
      missingConstraints.push(`UNIQUE ${uq.name ?? "(unnamed)"}: (${uq.cols.join(",")})`);
    }
  }
  for (const name of expectedCheckNames) {
    if (!actualNamedConstraints.has(name)) {
      missingConstraints.push(`CHECK ${name}`);
    }
  }
  const actualPks = actualConstraints.filter((c) => c.type === "p");
  const actualPkColSets = new Set(actualPks.map((c) => c.columns.slice().sort().join(",")));
  for (const pk of expectedPks) {
    if (!actualPkColSets.has(pk.cols.slice().sort().join(","))) {
      missingConstraints.push(`PRIMARY KEY ${pk.name ?? "(unnamed)"}: (${pk.cols.join(",")})`);
    }
  }
  const expectedIndexes = [];
  if (ebSym && typeof tableSchema[ebSym] === "function") {
    const ecCols = ecSym ? tableSchema[ecSym] : expectedCols;
    const cfg = tableSchema[ebSym](ecCols);
    const items = Array.isArray(cfg) ? cfg : Object.values(cfg ?? {});
    for (const item of items) {
      const ctor = item?.constructor?.name;
      if ((ctor === "IndexBuilder" || ctor === "UniqueIndexBuilder") && item.config?.name) {
        const c = item.config;
        const cols = (c.columns ?? []).map((col) => {
          if (col?.name) return col.name;
          if (is(col, SQL)) return normalizeIndexExpr(renderSql(col, `index column on ${tableName}`));
          throw new Error(`[component-schema-push] Unsupported index column on ${tableName}`);
        });
        expectedIndexes.push({
          name: c.name,
          isUnique: ctor === "UniqueIndexBuilder" || !!c.unique,
          method: (c.method ?? "btree").toLowerCase(),
          columns: cols,
          predicate: c.where ? normalizeIndexExpr(renderSql(c.where, `index WHERE on ${tableName}`)) : null
        });
      }
    }
  }
  const actualIndexes = await getTableIndexInfo(tableName);
  const actualIndexByName = new Map(actualIndexes.map((i) => [i.name, i]));
  const missingIndexes = [];
  for (const exp of expectedIndexes) {
    const actual = actualIndexByName.get(exp.name);
    if (!actual) {
      missingIndexes.push(exp.name);
      continue;
    }
    const mismatches = [];
    if (exp.isUnique !== actual.isUnique) {
      mismatches.push(`unique: expected ${exp.isUnique}, found ${actual.isUnique}`);
    }
    if (exp.method !== actual.method.toLowerCase()) {
      mismatches.push(`method: expected ${exp.method}, found ${actual.method}`);
    }
    const actualCols2 = actual.columns.map((c) => normalizeIndexExpr(c));
    if (exp.columns.length !== actualCols2.length || exp.columns.some((c, i) => c !== actualCols2[i])) {
      mismatches.push(`columns: expected [${exp.columns.join(", ")}], found [${actualCols2.join(", ")}]`);
    }
    const expPred = exp.predicate;
    const actPred = actual.predicate ? normalizeIndexExpr(actual.predicate) : null;
    if ((expPred ?? "") !== (actPred ?? "")) {
      mismatches.push(`predicate: expected ${expPred ?? "(none)"}, found ${actPred ?? "(none)"}`);
    }
    if (mismatches.length) {
      missingIndexes.push(`${exp.name} mismatch: ${mismatches.join("; ")}`);
    }
  }
  return { tableName, missingColumns, extraColumns, typeMismatches, missingConstraints, missingIndexes };
}
function normalizeIndexExpr(s) {
  let out = s.toLowerCase().trim();
  out = out.replace(/\bpublic\./g, "");
  out = out.replace(/"([a-z_][a-z0-9_]*)"\."([a-z_][a-z0-9_]*)"/g, "$2");
  out = out.replace(/\b([a-z_][a-z0-9_]*)\.([a-z_][a-z0-9_]*)\b/g, "$2");
  out = out.replace(/\s+/g, " ");
  while (out.startsWith("(") && out.endsWith(")")) {
    let depth = 0, balanced = true;
    for (let i = 0; i < out.length; i++) {
      if (out[i] === "(") depth++;
      else if (out[i] === ")") {
        depth--;
        if (depth === 0 && i < out.length - 1) {
          balanced = false;
          break;
        }
      }
    }
    if (!balanced) break;
    out = out.slice(1, -1).trim();
  }
  if (out.startsWith('"') && out.endsWith('"') && !out.slice(1, -1).includes('"')) {
    out = out.slice(1, -1);
  }
  return out;
}
async function generateDriftFixStatements(tableSchema, tableName) {
  const stmts = [];
  const drift = await detectSchemaDrift(tableSchema, tableName);
  const expectedCols = getTableColumns(tableSchema);
  for (const entry of drift.typeMismatches) {
    const m = /^(\S+)\s+expected\s+(.+?),\s+found\s+/.exec(entry);
    if (!m) continue;
    const [, colName, expectedType] = m;
    let col;
    for (const [k, c] of Object.entries(expectedCols)) {
      if ((c.name || k) === colName) {
        col = c;
        break;
      }
    }
    if (!col) continue;
    stmts.push(
      `ALTER TABLE "${tableName}" ALTER COLUMN "${colName}" TYPE ${expectedType} USING "${colName}"::text::${expectedType}`
    );
  }
  const enumsNeeded = /* @__PURE__ */ new Set();
  for (const colName of drift.missingColumns) {
    let key;
    let col;
    for (const [k, c] of Object.entries(expectedCols)) {
      if ((c.name || k) === colName) {
        key = k;
        col = c;
        break;
      }
    }
    if (!key) continue;
    const frag = buildColumnFragment(col, key, tableName, enumsNeeded);
    stmts.push(`ALTER TABLE "${tableName}" ADD COLUMN IF NOT EXISTS ${frag.def}`);
  }
  const missingSet = new Set(drift.missingConstraints);
  const wrapDo = (sql) => `DO $$ BEGIN ${sql}; EXCEPTION WHEN duplicate_object THEN NULL; WHEN duplicate_table THEN NULL; END $$`;
  for (const fk of getInlineForeignKeys(tableSchema)) {
    const ref = fk.reference();
    const ftName = getTableName(ref.foreignTable);
    if (!ftName) continue;
    const cols = ref.columns.map((c) => c.name);
    const fcols = ref.foreignColumns.map((c) => c.name);
    const tag = `FK ${fk.name ?? ref.name ?? "(unnamed)"}: ${cols.join(",")} -> ${ftName}(${fcols.join(",")})`;
    if (!missingSet.has(tag)) continue;
    const name = fk.name ?? ref.name ?? `${tableName}_${cols.join("_")}_fkey`;
    const colsQ = cols.map((c) => `"${c}"`).join(", ");
    const fcolsQ = fcols.map((c) => `"${c}"`).join(", ");
    let s = `ALTER TABLE "${tableName}" ADD CONSTRAINT "${name}" FOREIGN KEY (${colsQ}) REFERENCES "${ftName}" (${fcolsQ})`;
    if (fk.onDelete) s += ` ON DELETE ${fk.onDelete.toUpperCase()}`;
    if (fk.onUpdate) s += ` ON UPDATE ${fk.onUpdate.toUpperCase()}`;
    stmts.push(wrapDo(s));
  }
  for (const [colKey, col] of Object.entries(expectedCols)) {
    if (!col.isUnique) continue;
    const dbName = col.name || colKey;
    const ucName = col.uniqueName || `${tableName}_${dbName}_unique`;
    const tag = `UNIQUE ${ucName}: (${dbName})`;
    if (!missingSet.has(tag)) continue;
    stmts.push(wrapDo(`ALTER TABLE "${tableName}" ADD CONSTRAINT "${ucName}" UNIQUE ("${dbName}")`));
  }
  const ebSym = getSym(tableSchema, EXTRA_CONFIG_BUILDER_SYM);
  const ecSym = getSym(tableSchema, EXTRA_CONFIG_COLS_SYM);
  if (ebSym && typeof tableSchema[ebSym] === "function") {
    const ecCols = ecSym ? tableSchema[ecSym] : expectedCols;
    const cfg = tableSchema[ebSym](ecCols);
    const items = Array.isArray(cfg) ? cfg : Object.values(cfg ?? {});
    for (const item of items) {
      if (!item) continue;
      const ctor = item.constructor?.name;
      if (ctor === "UniqueConstraintBuilder") {
        const cols = (item.columns ?? []).map((c) => c.name);
        const name = item.name ?? `${tableName}_${cols.join("_")}_unique`;
        const tag = `UNIQUE ${item.name ?? "(unnamed)"}: (${cols.join(",")})`;
        if (!missingSet.has(tag)) continue;
        const colsQ = cols.map((c) => `"${c}"`).join(", ");
        let s = `ALTER TABLE "${tableName}" ADD CONSTRAINT "${name}" UNIQUE`;
        if (item.nullsNotDistinctConfig) s += " NULLS NOT DISTINCT";
        s += ` (${colsQ})`;
        stmts.push(wrapDo(s));
      } else if (ctor === "ForeignKeyBuilder") {
        const built = item.build(tableSchema);
        const ref = built.reference();
        const ftName = getTableName(ref.foreignTable);
        if (!ftName) continue;
        const cols = ref.columns.map((c) => c.name);
        const fcols = ref.foreignColumns.map((c) => c.name);
        const tag = `FK ${built.name ?? ref.name ?? "(unnamed)"}: ${cols.join(",")} -> ${ftName}(${fcols.join(",")})`;
        if (!missingSet.has(tag)) continue;
        const name = built.name ?? ref.name ?? `${tableName}_${cols.join("_")}_fkey`;
        const colsQ = cols.map((c) => `"${c}"`).join(", ");
        const fcolsQ = fcols.map((c) => `"${c}"`).join(", ");
        let s = `ALTER TABLE "${tableName}" ADD CONSTRAINT "${name}" FOREIGN KEY (${colsQ}) REFERENCES "${ftName}" (${fcolsQ})`;
        if (built.onDelete) s += ` ON DELETE ${built.onDelete.toUpperCase()}`;
        if (built.onUpdate) s += ` ON UPDATE ${built.onUpdate.toUpperCase()}`;
        stmts.push(wrapDo(s));
      } else if (ctor === "CheckBuilder") {
        if (!item.name) continue;
        const tag = `CHECK ${item.name}`;
        if (!missingSet.has(tag)) continue;
        const expr = renderSql(item.value, `check ${item.name} on ${tableName}`);
        stmts.push(wrapDo(`ALTER TABLE "${tableName}" ADD CONSTRAINT "${item.name}" CHECK (${expr})`));
      } else if (ctor === "PrimaryKeyBuilder") {
        const cols = (item.columns ?? []).map((c) => c.name);
        const tag = `PRIMARY KEY ${item.name ?? "(unnamed)"}: (${cols.join(",")})`;
        if (!missingSet.has(tag)) continue;
        const name = item.name ?? `${tableName}_pk`;
        const colsQ = cols.map((c) => `"${c}"`).join(", ");
        stmts.push(wrapDo(`ALTER TABLE "${tableName}" ADD CONSTRAINT "${name}" PRIMARY KEY (${colsQ})`));
      } else if (ctor === "IndexBuilder" || ctor === "UniqueIndexBuilder") {
        const name = item.config?.name;
        if (!name) continue;
        if (!drift.missingIndexes.some((e) => e === name || e.startsWith(`${name} `))) continue;
        stmts.push(renderIndex(item, tableName));
      }
    }
  }
  return stmts;
}
async function dropComponentSchema(componentId) {
  const component = getComponentById(componentId);
  if (!component) {
    throw new Error(`Component not found: ${componentId}`);
  }
  if (!component.managesSchema || !component.schemaManifest) {
    throw new Error(`Component ${componentId} does not manage a schema`);
  }
  for (const tableName of component.schemaManifest.tables) {
    await storage.rawSql.execute(`DROP TABLE IF EXISTS ${tableName} CASCADE`);
  }
}
var dialect, NAME_SYM, COLUMNS_SYM, EXTRA_CONFIG_COLS_SYM, EXTRA_CONFIG_BUILDER_SYM, INLINE_FKS_SYM, ComponentSchemaDriftError, PG_TYPE_ALIASES;
var init_component_schema_push = __esm({
  "server/services/component-schema-push.ts"() {
    init_components();
    init_storage();
    init_utils();
    init_schema();
    dialect = new PgDialect();
    NAME_SYM = "drizzle:Name";
    COLUMNS_SYM = "drizzle:Columns";
    EXTRA_CONFIG_COLS_SYM = "drizzle:ExtraConfigColumns";
    EXTRA_CONFIG_BUILDER_SYM = "drizzle:ExtraConfigBuilder";
    INLINE_FKS_SYM = "drizzle:PgInlineForeignKeys";
    ComponentSchemaDriftError = class extends Error {
      constructor(reports) {
        super(formatDriftMessage(reports));
        this.name = "ComponentSchemaDriftError";
        this.reports = reports;
      }
    };
    PG_TYPE_ALIASES = {
      varchar: ["character varying", "varchar"],
      "character varying": ["character varying", "varchar"],
      text: ["text"],
      integer: ["integer", "int4"],
      int: ["integer", "int4"],
      bigint: ["bigint", "int8"],
      smallint: ["smallint", "int2"],
      serial: ["integer", "int4"],
      bigserial: ["bigint", "int8"],
      boolean: ["boolean", "bool"],
      bool: ["boolean", "bool"],
      jsonb: ["jsonb"],
      json: ["json"],
      date: ["date"],
      time: ["time without time zone", "time"],
      timestamp: ["timestamp without time zone", "timestamp"],
      "timestamp with time zone": ["timestamp with time zone", "timestamptz"],
      timestamptz: ["timestamp with time zone", "timestamptz"],
      numeric: ["numeric"],
      decimal: ["numeric"],
      uuid: ["uuid"],
      bytea: ["bytea"],
      "double precision": ["double precision", "float8"],
      real: ["real", "float4"]
    };
  }
});

export {
  ComponentSchemaDriftError,
  pushComponentSchema,
  sortTablesByDependencies,
  generateCreateStatements,
  detectSchemaDrift,
  generateDriftFixStatements,
  dropComponentSchema,
  init_component_schema_push
};
