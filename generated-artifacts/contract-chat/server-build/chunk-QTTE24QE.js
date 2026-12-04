import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  PluginRegistry,
  isPluginComponentEnabledSync
} from "./chunk-ZCCRDS4B.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  contactPostal,
  contacts,
  employers,
  init_schema11 as init_schema,
  optionsGender,
  optionsWorkerRelationType,
  phoneNumbers,
  trustBenefits,
  trustWmb,
  workerRelations,
  workers
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/trust/provider-edi/base.ts
import { and, eq, inArray } from "drizzle-orm";
function str(v) {
  return v == null ? "" : String(v);
}
function padField(value, field) {
  const v = value.slice(0, field.width);
  return field.align === "right" ? v.padStart(field.width, "0") : v.padEnd(field.width, " ");
}
function encodeFixedWidthRow(fields, row) {
  return fields.map((f) => padField(f.get ? f.get(row) : "", f)).join("");
}
function ymdCompact(value) {
  if (!value) return "";
  const s = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.replace(/-/g, "") : "";
}
function padSsn(ssn) {
  const digits = String(ssn ?? "").replace(/\D/g, "");
  return digits ? digits.padStart(9, "0").slice(-9) : "";
}
function phoneDigits(phone) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  return digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits.slice(0, 10);
}
function readAsOfYmd(ctx) {
  const input = ctx.input ?? {};
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  return typeof input.asOfDate === "string" && input.asOfDate ? input.asOfDate : today;
}
function effectiveBenefitSiriusIds(ctx, registeredSiriusIds) {
  const override = (ctx.configData ?? {}).benefitSiriusId;
  if (typeof override === "string" && override) return [override];
  return [...registeredSiriusIds];
}
async function resolveBenefitIds(ctx, benefitSiriusIds) {
  const rows = await ctx.storage.readOnly.query(
    async (db) => db.select({ id: trustBenefits.id, siriusId: trustBenefits.siriusId }).from(trustBenefits).where(inArray(trustBenefits.siriusId, [...benefitSiriusIds]))
  );
  const found = new Map(rows.map((r) => [r.siriusId, r.id]));
  const missing = benefitSiriusIds.filter((s) => !found.has(s));
  if (missing.length) {
    throw new Error(
      `No trust benefit found with Sirius ID '${missing.join("', '")}' \u2014 check the EDI configuration.`
    );
  }
  return benefitSiriusIds.map((s) => found.get(s));
}
async function wmbPrimaryKeys(ctx, benefitSiriusIds) {
  const siriusIds = effectiveBenefitSiriusIds(ctx, benefitSiriusIds);
  const benefitIds = await resolveBenefitIds(ctx, siriusIds);
  const asOfYmd = readAsOfYmd(ctx);
  const asOfYear = Number(asOfYmd.slice(0, 4));
  const asOfMonth = Number(asOfYmd.slice(5, 7));
  const wmbRows = await ctx.storage.readOnly.query(
    async (db) => db.select({
      id: trustWmb.id,
      workerId: trustWmb.workerId,
      employerSiriusId: employers.siriusId
    }).from(trustWmb).leftJoin(employers, eq(trustWmb.employerId, employers.id)).where(
      and(
        inArray(trustWmb.benefitId, benefitIds),
        eq(trustWmb.year, asOfYear),
        eq(trustWmb.month, asOfMonth)
      )
    )
  );
  const byWorker = /* @__PURE__ */ new Map();
  for (const row of wmbRows) {
    const prev = byWorker.get(row.workerId);
    if (!prev) {
      byWorker.set(row.workerId, row);
      continue;
    }
    const prevCobra = prev.employerSiriusId === "COBRA";
    const rowCobra = row.employerSiriusId === "COBRA";
    if (prevCobra && !rowCobra || prevCobra === rowCobra && row.id < prev.id) {
      byWorker.set(row.workerId, row);
    }
  }
  return Array.from(byWorker.values()).map((r) => r.id);
}
async function buildMemberUnits(keys, ctx) {
  const asOfYmd = readAsOfYmd(ctx);
  return ctx.storage.readOnly.query(async (db) => {
    const wmbRows = await db.select().from(trustWmb).where(inArray(trustWmb.id, keys));
    const employerIds = Array.from(
      new Set(wmbRows.map((e) => e.employerId).filter(Boolean))
    );
    const cobraEmployers = employerIds.length ? await db.select({ id: employers.id }).from(employers).where(
      and(
        inArray(employers.id, employerIds),
        eq(employers.siriusId, "COBRA")
      )
    ) : [];
    const cobraEmployerIds = new Set(cobraEmployers.map((e) => e.id));
    const workerIds = Array.from(new Set(wmbRows.map((r) => r.workerId)));
    const benefitIds = Array.from(new Set(wmbRows.map((r) => r.benefitId)));
    const allMonths = workerIds.length ? await db.select({
      workerId: trustWmb.workerId,
      year: trustWmb.year,
      month: trustWmb.month
    }).from(trustWmb).where(
      and(
        inArray(trustWmb.workerId, workerIds),
        inArray(trustWmb.benefitId, benefitIds)
      )
    ) : [];
    const monthsByWorker = /* @__PURE__ */ new Map();
    for (const m of allMonths) {
      let set = monthsByWorker.get(m.workerId);
      if (!set) monthsByWorker.set(m.workerId, set = /* @__PURE__ */ new Set());
      set.add(`${m.year}-${m.month}`);
    }
    function coverageStartFor(workerId, year, month) {
      const set = monthsByWorker.get(workerId);
      let y = year;
      let m = month;
      while (set) {
        let py = y;
        let pm = m - 1;
        if (pm === 0) {
          pm = 12;
          py -= 1;
        }
        if (!set.has(`${py}-${pm}`)) break;
        y = py;
        m = pm;
      }
      return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-01`;
    }
    async function primaryPostal(contactId) {
      const [postal] = await db.select({
        street: contactPostal.street,
        city: contactPostal.city,
        state: contactPostal.state,
        postalCode: contactPostal.postalCode
      }).from(contactPostal).where(
        and(
          eq(contactPostal.contactId, contactId),
          eq(contactPostal.isActive, true),
          eq(contactPostal.isPrimary, true)
        )
      );
      return postal ?? null;
    }
    async function primaryPhone(contactId) {
      const [phone] = await db.select({ phoneNumber: phoneNumbers.phoneNumber }).from(phoneNumbers).where(
        and(
          eq(phoneNumbers.contactId, contactId),
          eq(phoneNumbers.isActive, true),
          eq(phoneNumbers.isPrimary, true)
        )
      );
      return phone?.phoneNumber ?? null;
    }
    const units = [];
    for (const wmb of wmbRows) {
      const [subscriber] = await db.select(personColumns).from(workers).innerJoin(contacts, eq(workers.contactId, contacts.id)).leftJoin(optionsGender, eq(contacts.gender, optionsGender.id)).where(eq(workers.id, wmb.workerId));
      if (!subscriber) continue;
      const subscriberPostal = await primaryPostal(subscriber.contactId);
      const subscriberPhone = await primaryPhone(subscriber.contactId);
      const relations = await db.select({
        relationId: workerRelations.id,
        relationSiriusId: optionsWorkerRelationType.siriusId,
        startYmd: workerRelations.startYmd,
        endYmd: workerRelations.endYmd,
        ...personColumns
      }).from(workerRelations).innerJoin(workers, eq(workerRelations.worker2, workers.id)).innerJoin(contacts, eq(workers.contactId, contacts.id)).leftJoin(optionsGender, eq(contacts.gender, optionsGender.id)).innerJoin(
        optionsWorkerRelationType,
        eq(workerRelations.relationType, optionsWorkerRelationType.id)
      ).where(eq(workerRelations.worker1, wmb.workerId));
      const activeRelations = relations.filter(
        (rel) => rel.startYmd && rel.startYmd <= asOfYmd && !(rel.endYmd && rel.endYmd < asOfYmd)
      );
      const dependents = [];
      for (const rel of activeRelations) {
        dependents.push({
          relationId: rel.relationId,
          relationSiriusId: rel.relationSiriusId ?? null,
          ssn: rel.ssn,
          contactId: rel.contactId,
          givenName: rel.givenName,
          familyName: rel.familyName,
          middleName: rel.middleName,
          birthDate: rel.birthDate,
          genderCode: rel.genderCode,
          postal: await primaryPostal(rel.contactId),
          phoneNumber: await primaryPhone(rel.contactId)
        });
      }
      units.push({
        wmb,
        isCobra: cobraEmployerIds.has(wmb.employerId),
        coverageStartYmd: coverageStartFor(wmb.workerId, wmb.year, wmb.month),
        subscriber: {
          ...subscriber,
          postal: subscriberPostal,
          phoneNumber: subscriberPhone
        },
        dependents
      });
    }
    return units;
  });
}
function displayName(p) {
  return [p.givenName, p.familyName].filter(Boolean).join(" ");
}
function postalFields(postal) {
  return {
    street: postal?.street ?? "",
    city: postal?.city ?? "",
    state: postal?.state ?? "",
    zip: String(postal?.postalCode ?? "").replace(/\D/g, "").slice(0, 5)
  };
}
var personColumns;
var init_base = __esm({
  "server/plugins/trust/provider-edi/base.ts"() {
    "use strict";
    init_schema();
    personColumns = {
      ssn: workers.ssn,
      contactId: contacts.id,
      givenName: contacts.given,
      familyName: contacts.family,
      middleName: contacts.middle,
      birthDate: contacts.birthDate,
      genderCode: optionsGender.code
    };
  }
});

// server/plugins/trust/provider-edi/registry.ts
function pluginToMetadata(p) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    requiredComponent: p.requiredComponent,
    hidden: p.hidden
  };
}
function pluginToManifestEntry(p) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    requiredComponent: p.requiredComponent,
    componentId: p.requiredComponent ?? "",
    componentEnabled: isPluginComponentEnabledSync(p),
    configSchema: p.configSchema
  };
}
function registerTrustProviderEdiPlugin(plugin) {
  trustProviderEdiPluginRegistry.register(plugin);
}
var TrustProviderEdiPluginRegistry, trustProviderEdiPluginRegistry;
var init_registry = __esm({
  "server/plugins/trust/provider-edi/registry.ts"() {
    init_logger();
    init_base();
    init_core();
    TrustProviderEdiPluginRegistry = class extends PluginRegistry {
      constructor() {
        super({
          kind: "trust-provider-edi",
          getMetadata: pluginToMetadata,
          toManifestEntry: pluginToManifestEntry,
          allowOverwrite: true
        });
      }
      register(plugin) {
        if (!plugin.getPrimaryKeys) {
          const siriusIds = plugin.benefitSiriusIds;
          if (!siriusIds?.length) {
            throw new Error(
              `Trust provider EDI plugin '${plugin.id}' must declare benefitSiriusIds or implement getPrimaryKeys.`
            );
          }
          plugin.getPrimaryKeys = (ctx) => wmbPrimaryKeys(ctx, siriusIds);
        }
        super.register(plugin);
        logger.info(`Trust provider EDI plugin registered: ${plugin.id}`, {
          service: "trust-provider-edi-registry"
        });
      }
    };
    trustProviderEdiPluginRegistry = new TrustProviderEdiPluginRegistry();
  }
});

export {
  str,
  encodeFixedWidthRow,
  ymdCompact,
  padSsn,
  phoneDigits,
  readAsOfYmd,
  buildMemberUnits,
  displayName,
  postalFields,
  init_base,
  trustProviderEdiPluginRegistry,
  registerTrustProviderEdiPlugin,
  init_registry
};
