import {
  defineLoggingConfig,
  init_logging,
  withStorageLogging
} from "./chunk-75MDI2AZ.js";
import {
  getClient,
  init_transaction_context
} from "./chunk-HVPAGSF3.js";
import {
  createNoopValidator,
  init_validation
} from "./chunk-SXDM5BWQ.js";
import {
  bulkMediumEnum,
  init_schema11 as init_schema,
  insertOptionsWorkerBadgeTypeSchema,
  optionsCertifications,
  optionsClassifications,
  optionsCommTags,
  optionsDepartment,
  optionsDispatchJobType,
  optionsEdlsShowStatus,
  optionsEdlsTasks,
  optionsEmployerContactType,
  optionsEmployerType,
  optionsEmploymentStatus,
  optionsEventType,
  optionsFileType,
  optionsGender,
  optionsGrievanceCategory,
  optionsGrievanceComplaints,
  optionsGrievanceRemedies,
  optionsGrievanceRoles,
  optionsGrievanceSettlementType,
  optionsGrievanceStatus,
  optionsGrievanceSteps,
  optionsIndustry,
  optionsLedgerPaymentType,
  optionsNoteType,
  optionsSkills,
  optionsTrustBenefitType,
  optionsTrustProviderType,
  optionsWorkerBadgeTypes,
  optionsWorkerBanType,
  optionsWorkerIdType,
  optionsWorkerMs,
  optionsWorkerRatings,
  optionsWorkerRelationType,
  optionsWorkerWs
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/entity-notes/registry.ts
function registerEntityNoteContext(context) {
  if (contexts.has(context.id)) {
    throw new Error(`Entity note context "${context.id}" is already registered`);
  }
  contexts.set(context.id, context);
}
function getEntityNoteContext(id) {
  return contexts.get(id);
}
function listEntityNoteContexts() {
  return Array.from(contexts.values());
}
var contexts;
var init_registry = __esm({
  "server/services/entity-notes/registry.ts"() {
    "use strict";
    contexts = /* @__PURE__ */ new Map();
  }
});

// server/services/entity-files/registry.ts
function registerEntityFileContext(context) {
  if (contexts2.has(context.id)) {
    throw new Error(`Entity file context "${context.id}" is already registered`);
  }
  contexts2.set(context.id, context);
}
function getEntityFileContext(id) {
  return contexts2.get(id);
}
function listEntityFileContexts() {
  return Array.from(contexts2.values());
}
var contexts2;
var init_registry2 = __esm({
  "server/services/entity-files/registry.ts"() {
    "use strict";
    contexts2 = /* @__PURE__ */ new Map();
  }
});

// server/storage/unified-options.ts
import { eq, asc, getTableName } from "drizzle-orm";
function fieldsToJsonSchema(fields) {
  const properties = {};
  const required = [];
  const uiSchema = {};
  for (const f of fields) {
    let prop = { title: f.label };
    if (f.helperText) prop.description = f.helperText;
    switch (f.inputType) {
      case "text":
        prop.type = "string";
        if (f.required) prop.minLength = 1;
        break;
      case "textarea":
        prop.type = "string";
        if (f.required) prop.minLength = 1;
        uiSchema[f.name] = { ...uiSchema[f.name], "ui:widget": "textarea" };
        break;
      case "number":
        prop.type = "integer";
        break;
      case "checkbox":
        prop.type = "boolean";
        prop.default = f.default ?? false;
        break;
      case "icon":
        prop.type = "string";
        prop["x-widget"] = "icon";
        break;
      case "color":
        prop.type = "string";
        prop["x-widget"] = "color";
        break;
      case "select-options":
        prop.type = "string";
        if (f.selectOptionsType) {
          prop["x-options-resource"] = f.selectOptionsType;
        }
        if (f.required) prop.minLength = 1;
        break;
      case "select-self":
        prop.type = ["string", "null"];
        prop["x-options-self"] = true;
        break;
      case "multi-enum": {
        prop.type = "array";
        prop.uniqueItems = true;
        const values = (f.enumOptions ?? []).map((o) => o.value);
        const items = { type: "string", enum: values };
        const labels = (f.enumOptions ?? []).map((o) => o.label ?? o.value);
        if (labels.some((l, i) => l !== values[i])) {
          items.enumNames = labels;
        }
        prop.items = items;
        if (f.required) prop.minItems = 1;
        break;
      }
      case "system-roles": {
        prop.type = "array";
        prop.uniqueItems = true;
        prop.items = { type: "string" };
        prop["x-widget"] = "system-roles";
        if (f.required) prop.minItems = 1;
        break;
      }
      case "worker-ban-plugins": {
        prop.type = "array";
        prop.uniqueItems = true;
        prop.items = { type: "string" };
        prop["x-widget"] = "worker-ban-plugins";
        if (f.required) prop.minItems = 1;
        break;
      }
      case "enum": {
        prop.type = "string";
        const values = (f.enumOptions ?? []).map((o) => o.value);
        prop.enum = values;
        const labels = (f.enumOptions ?? []).map((o) => o.label ?? o.value);
        if (labels.some((l, i) => l !== values[i])) {
          prop.enumNames = labels;
        }
        if (f.required) prop.minLength = 1;
        break;
      }
    }
    if (f.placeholder) {
      uiSchema[f.name] = {
        ...uiSchema[f.name],
        "ui:placeholder": f.placeholder
      };
    }
    if (f.dataField) {
      prop["x-data-field"] = true;
    }
    properties[f.name] = prop;
    if (f.required) required.push(f.name);
  }
  const schema = {
    type: "object",
    properties,
    ...required.length > 0 ? { required } : {}
  };
  return { schema, uiSchema };
}
function resolveFieldChoices(fields) {
  return fields.map(
    (field) => field.enumOptionsResolver ? { ...field, enumOptions: field.enumOptionsResolver() } : field
  );
}
function getTable(type) {
  const metadata = optionsMetadata[type];
  if (!metadata) {
    throw new Error(`Unknown options type: ${type}`);
  }
  return metadata;
}
function createUnifiedOptionsStorageImpl() {
  return {
    async list(type) {
      const client = getClient();
      const { table, orderByColumn } = getTable(type);
      const tableAny = table;
      if (orderByColumn && tableAny[orderByColumn]) {
        return client.select().from(table).orderBy(asc(tableAny[orderByColumn]));
      }
      return client.select().from(table);
    },
    async get(type, id) {
      const client = getClient();
      const { table } = getTable(type);
      const tableAny = table;
      const [result] = await client.select().from(table).where(eq(tableAny.id, id));
      return result || void 0;
    },
    async create(type, data) {
      validate.validateOrThrow(type);
      const metadata = getTable(type);
      if (metadata.writeSchema) data = metadata.writeSchema.parse(data);
      if (metadata.supportsParent && data.parent) {
        const allItems = await this.list(type);
        const parentExists = allItems.some((item) => item.id === data.parent);
        if (!parentExists) {
          throw new Error("Parent does not exist");
        }
      }
      const client = getClient();
      const { table } = getTable(type);
      const [result] = await client.insert(table).values(data).returning();
      return result;
    },
    async update(type, id, data) {
      validate.validateOrThrow(type);
      const metadata = getTable(type);
      if (metadata.writeSchema) data = metadata.writeSchema.partial().parse(data);
      if (metadata.supportsParent && data.parent !== void 0) {
        if (data.parent === id) {
          throw new Error("An item cannot be its own parent");
        }
        if (data.parent !== null) {
          const allItems = await this.list(type);
          const parentExists = allItems.some((item) => item.id === data.parent);
          if (!parentExists) {
            throw new Error("Parent does not exist");
          }
          const wouldCreateCycle = (targetId, newParentId) => {
            const itemMap = new Map(allItems.map((item) => [item.id, item]));
            itemMap.set(targetId, { ...itemMap.get(targetId), parent: newParentId });
            let current = newParentId;
            const visited = /* @__PURE__ */ new Set();
            while (current) {
              if (visited.has(current)) return true;
              if (current === targetId) return true;
              visited.add(current);
              const item = itemMap.get(current);
              current = item?.parent || null;
            }
            return false;
          };
          if (wouldCreateCycle(id, data.parent)) {
            throw new Error("This change would create a circular reference");
          }
        }
      }
      const client = getClient();
      const { table } = metadata;
      const tableAny = table;
      const [result] = await client.update(table).set(data).where(eq(tableAny.id, id)).returning();
      return result || void 0;
    },
    async delete(type, id) {
      const client = getClient();
      const { table } = getTable(type);
      const tableAny = table;
      const result = await client.delete(tableAny).where(eq(tableAny.id, id)).returning();
      return result.length > 0;
    },
    getMetadata(type) {
      return optionsMetadata[type];
    },
    getDefinition(type) {
      const metadata = optionsMetadata[type];
      if (!metadata) return void 0;
      const fields = resolveFieldChoices(metadata.fields);
      const { schema, uiSchema } = fieldsToJsonSchema(fields);
      return {
        type,
        displayName: metadata.displayName,
        description: metadata.description,
        singularName: metadata.singularName,
        pluralName: metadata.pluralName,
        fields,
        schema,
        uiSchema,
        supportsSequencing: metadata.supportsSequencing ?? false,
        supportsParent: metadata.supportsParent ?? false,
        requiredComponent: metadata.requiredComponent
      };
    },
    getAllDefinitions() {
      return Object.keys(optionsMetadata).map((type) => {
        const metadata = optionsMetadata[type];
        const fields = resolveFieldChoices(metadata.fields);
        const { schema, uiSchema } = fieldsToJsonSchema(fields);
        return {
          type,
          displayName: metadata.displayName,
          description: metadata.description,
          singularName: metadata.singularName,
          pluralName: metadata.pluralName,
          fields,
          schema,
          uiSchema,
          supportsSequencing: metadata.supportsSequencing ?? false,
          supportsParent: metadata.supportsParent ?? false,
          requiredComponent: metadata.requiredComponent
        };
      });
    },
    getAllTypes() {
      return Object.keys(optionsMetadata);
    }
  };
}
function createUnifiedOptionsStorage() {
  return withStorageLogging(createUnifiedOptionsStorageImpl(), unifiedOptionsLoggingConfig);
}
var validate, optionsMetadata, unifiedOptionsLoggingConfig;
var init_unified_options = __esm({
  "server/storage/unified-options.ts"() {
    init_validation();
    init_transaction_context();
    init_schema();
    init_registry();
    init_registry2();
    init_logging();
    validate = createNoopValidator();
    optionsMetadata = {
      "worker-badge-type": {
        table: optionsWorkerBadgeTypes,
        displayName: "Worker Badge Type",
        description: "Manage badge types awarded through system activity",
        singularName: "Worker Badge Type",
        pluralName: "Worker Badge Types",
        orderByColumn: "name",
        loggingModule: "options.workerBadgeTypes",
        requiredFields: ["name"],
        optionalFields: ["icon", "siriusId", "description", "data"],
        requiredComponent: "worker.badges",
        supportsSequencing: false,
        writeSchema: insertOptionsWorkerBadgeTypeSchema,
        fields: [
          { name: "icon", label: "Icon", inputType: "icon", required: false, showInTable: true, columnHeader: "Icon", columnWidth: "80px" },
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Badge type name", showInTable: true, columnHeader: "Name" },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "Optional external ID", showInTable: true, columnHeader: "Sirius ID" },
          { name: "description", label: "Description", inputType: "textarea", required: false, showInTable: true, columnHeader: "Description" }
        ]
      },
      "department": {
        table: optionsDepartment,
        displayName: "Department",
        description: "Manage organizational departments",
        singularName: "Department",
        pluralName: "Departments",
        orderByColumn: "name",
        loggingModule: "options.departments",
        requiredFields: ["name"],
        optionalFields: ["description", "data"],
        supportsSequencing: false,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Department name", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description", showInTable: true, columnHeader: "Description" },
          { name: "availableForDispatch", label: "Available for dispatch?", inputType: "checkbox", required: false, helperText: "Allow this department to be selected on dispatch jobs and worker department preferences", showInTable: true, columnHeader: "Available for Dispatch", dataField: true, requiredComponent: "dispatch.department" }
        ]
      },
      "employer-type": {
        table: optionsEmployerType,
        displayName: "Employer Type",
        description: "Manage employer classification types",
        singularName: "Employer Type",
        pluralName: "Employer Types",
        orderByColumn: "sequence",
        loggingModule: "options.employerTypes",
        requiredFields: ["name"],
        optionalFields: ["description", "data", "sequence"],
        supportsSequencing: true,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Employer type name", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description", showInTable: true, columnHeader: "Description" }
        ]
      },
      "employer-contact-type": {
        table: optionsEmployerContactType,
        displayName: "Employer Contact Type",
        description: "Manage types of employer contacts",
        singularName: "Employer Contact Type",
        pluralName: "Employer Contact Types",
        orderByColumn: "name",
        loggingModule: "options.employerContactTypes",
        requiredFields: ["name"],
        optionalFields: ["description", "data"],
        supportsSequencing: false,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Contact type name", showInTable: true, columnHeader: "Name" },
          { name: "icon", label: "Icon", inputType: "icon", required: false, placeholder: "Select an icon", showInTable: true, columnHeader: "Icon", columnWidth: "80px", dataField: true },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description", showInTable: true, columnHeader: "Description" }
        ]
      },
      "worker-id-type": {
        table: optionsWorkerIdType,
        displayName: "Worker ID Type",
        description: "Manage types of worker identification",
        singularName: "Worker ID Type",
        pluralName: "Worker ID Types",
        orderByColumn: "sequence",
        loggingModule: "options.workerIdTypes",
        requiredFields: ["name"],
        optionalFields: ["siriusId", "sequence", "validator", "data"],
        supportsSequencing: true,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "ID type name", showInTable: true, columnHeader: "Name" },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" },
          { name: "validator", label: "Validator", inputType: "text", required: false, placeholder: "Validation pattern", showInTable: false },
          { name: "showOnLists", label: "Show on Lists", inputType: "checkbox", required: false, helperText: "Display this ID type on Worker List, Card Check report, and other list views", showInTable: true, columnHeader: "Show on Lists", dataField: true }
        ]
      },
      "gender": {
        table: optionsGender,
        displayName: "Gender",
        description: "Manage gender options for worker profiles",
        singularName: "Gender",
        pluralName: "Genders",
        orderByColumn: "sequence",
        loggingModule: "options.gender",
        requiredFields: ["name", "code"],
        optionalFields: ["nota", "sequence", "data"],
        supportsSequencing: true,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Gender name", showInTable: true, columnHeader: "Name" },
          { name: "code", label: "Code", inputType: "text", required: true, placeholder: "Short code (e.g., M, F)", showInTable: true, columnHeader: "Code" },
          { name: "nota", label: "Not Applicable", inputType: "checkbox", required: false, helperText: "Mark if this represents a non-answer", showInTable: false }
        ]
      },
      "trust-benefit-type": {
        table: optionsTrustBenefitType,
        displayName: "Trust Benefit Type",
        description: "Manage types of trust benefits",
        singularName: "Trust Benefit Type",
        pluralName: "Trust Benefit Types",
        orderByColumn: "sequence",
        loggingModule: "options.trustBenefitTypes",
        requiredFields: ["name"],
        optionalFields: ["siriusId", "description", "sequence", "data"],
        supportsSequencing: true,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Benefit type name", showInTable: true, columnHeader: "Name" },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "Optional Sirius ID", showInTable: true, columnHeader: "Sirius ID" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description", showInTable: true, columnHeader: "Description" }
        ]
      },
      "trust-provider-type": {
        table: optionsTrustProviderType,
        displayName: "Trust Provider Type",
        description: "Manage types of trust providers",
        singularName: "Trust Provider Type",
        pluralName: "Trust Provider Types",
        orderByColumn: "name",
        loggingModule: "options.trustProviderTypes",
        requiredFields: ["name"],
        optionalFields: ["description"],
        supportsSequencing: false,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Provider type name", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description", showInTable: true, columnHeader: "Description" }
        ]
      },
      "worker-ws": {
        table: optionsWorkerWs,
        displayName: "Worker Work Status",
        description: "Manage worker status options",
        singularName: "Worker Work Status",
        pluralName: "Worker Work Statuses",
        orderByColumn: "sequence",
        loggingModule: "options.workerWs",
        requiredFields: ["name"],
        optionalFields: ["shortName", "description", "sequence", "data"],
        supportsSequencing: true,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Status name", showInTable: true, columnHeader: "Name" },
          { name: "shortName", label: "Short Name", inputType: "text", required: false, placeholder: "Abbreviated name", showInTable: true, columnHeader: "Short Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description", showInTable: false }
        ]
      },
      "worker-ms": {
        table: optionsWorkerMs,
        displayName: "Worker Member Status",
        description: "Manage worker member status options",
        singularName: "Worker Member Status",
        pluralName: "Worker Member Statuses",
        orderByColumn: "sequence",
        loggingModule: "options.workerMs",
        requiredFields: ["name", "industryId"],
        optionalFields: ["code", "siriusId", "description", "sequence", "data"],
        supportsSequencing: true,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Member status name", showInTable: true, columnHeader: "Name" },
          { name: "code", label: "Code", inputType: "text", required: false, placeholder: "Optional code", showInTable: true, columnHeader: "Code" },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "Optional Sirius ID", showInTable: true, columnHeader: "Sirius ID" },
          { name: "industryId", label: "Industry", inputType: "select-options", required: true, selectOptionsType: "industry", showInTable: true, columnHeader: "Industry" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description", showInTable: false }
        ]
      },
      "employment-status": {
        table: optionsEmploymentStatus,
        displayName: "Employment Status",
        description: "Manage employment status options",
        singularName: "Employment Status",
        pluralName: "Employment Statuses",
        orderByColumn: "sequence",
        loggingModule: "options.employmentStatus",
        requiredFields: ["name", "code"],
        optionalFields: ["description", "sequence", "data", "employed"],
        supportsSequencing: true,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Status name", showInTable: true, columnHeader: "Name" },
          { name: "code", label: "Code", inputType: "text", required: true, placeholder: "Short code (e.g., FT, PT)", showInTable: true, columnHeader: "Code" },
          { name: "employed", label: "Employed", inputType: "checkbox", required: false, helperText: "Consider this status as employed", showInTable: true, columnHeader: "Employed" },
          { name: "color", label: "Color", inputType: "color", required: false, dataField: true, showInTable: true, columnHeader: "Color" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description", showInTable: false }
        ]
      },
      "event-type": {
        table: optionsEventType,
        displayName: "Event Type",
        description: "Manage types of events",
        singularName: "Event Type",
        pluralName: "Event Types",
        orderByColumn: "name",
        loggingModule: "options.eventTypes",
        bespokePath: "/config/event-types",
        requiredFields: ["name"],
        optionalFields: ["description", "data", "siriusId", "category", "config"],
        supportsSequencing: false,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Event type name", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description", showInTable: true, columnHeader: "Description" }
        ]
      },
      "dispatch-job-type": {
        table: optionsDispatchJobType,
        displayName: "Dispatch Job Type",
        description: "Manage types of dispatch jobs",
        singularName: "Dispatch Job Type",
        pluralName: "Dispatch Job Types",
        orderByColumn: "name",
        loggingModule: "options.dispatchJobTypes",
        bespokePath: "/config/dispatch-job-types",
        requiredFields: ["name"],
        optionalFields: ["description", "data"],
        supportsSequencing: false,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Job type name", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description", showInTable: true, columnHeader: "Description" }
        ]
      },
      "ledger-payment-type": {
        table: optionsLedgerPaymentType,
        displayName: "Ledger Payment Type",
        description: "Manage payment type options for ledger entries",
        singularName: "Ledger Payment Type",
        pluralName: "Ledger Payment Types",
        orderByColumn: "sequence",
        loggingModule: "options.ledgerPaymentTypes",
        bespokePath: "/config/ledger/payment-types",
        requiredFields: ["name", "category"],
        optionalFields: ["description", "sequence", "currencyCode", "data"],
        supportsSequencing: true,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Payment type name", showInTable: true, columnHeader: "Name" },
          { name: "category", label: "Category", inputType: "text", required: true, placeholder: "Payment category", showInTable: true, columnHeader: "Category" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description", showInTable: false },
          { name: "currencyCode", label: "Currency Code", inputType: "text", required: false, placeholder: "e.g., USD", showInTable: true, columnHeader: "Currency" }
        ]
      },
      "grievance-status": {
        table: optionsGrievanceStatus,
        displayName: "Grievance Status",
        description: "Manage status options for grievances",
        singularName: "Grievance Status",
        pluralName: "Grievance Statuses",
        orderByColumn: "sequence",
        loggingModule: "options.grievanceStatus",
        requiredFields: ["name"],
        optionalFields: ["description", "siriusId", "open", "sequence", "data"],
        supportsSequencing: true,
        requiredComponent: "grievance",
        fields: [
          { name: "icon", label: "Icon", inputType: "icon", required: false, showInTable: true, columnHeader: "Icon", columnWidth: "80px", dataField: true },
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., Open, In Review, Resolved", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description of this status", showInTable: true, columnHeader: "Description" },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" },
          { name: "open", label: "Open", inputType: "checkbox", required: false, default: true, helperText: "Marks whether this status represents an open grievance state", showInTable: true, columnHeader: "Open" }
        ]
      },
      "grievance-category": {
        table: optionsGrievanceCategory,
        displayName: "Grievance Category",
        description: "Manage category options for grievances",
        singularName: "Grievance Category",
        pluralName: "Grievance Categories",
        orderByColumn: "name",
        loggingModule: "options.grievanceCategory",
        requiredFields: ["name"],
        optionalFields: ["description", "data"],
        supportsSequencing: false,
        requiredComponent: "grievance",
        fields: [
          { name: "icon", label: "Icon", inputType: "icon", required: false, showInTable: true, columnHeader: "Icon", columnWidth: "80px", dataField: true },
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., Discipline, Pay, Safety", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description of this category", showInTable: true, columnHeader: "Description" }
        ]
      },
      "grievance-step": {
        table: optionsGrievanceSteps,
        displayName: "Grievance Step",
        description: "Manage step options for grievances",
        singularName: "Grievance Step",
        pluralName: "Grievance Steps",
        orderByColumn: "sequence",
        loggingModule: "options.grievanceStep",
        requiredFields: ["name", "actor"],
        optionalFields: ["description", "siriusId", "sequence", "data"],
        supportsSequencing: true,
        requiredComponent: "grievance",
        fields: [
          { name: "icon", label: "Icon", inputType: "icon", required: false, showInTable: true, columnHeader: "Icon", columnWidth: "80px", dataField: true },
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., Step 1, Mediation", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description of this step", showInTable: true, columnHeader: "Description" },
          { name: "actor", label: "Actor", inputType: "enum", required: true, enumOptions: [{ value: "union", label: "Union" }, { value: "employer", label: "Employer" }], showInTable: true, columnHeader: "Actor" },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" }
        ]
      },
      "grievance-complaint": {
        table: optionsGrievanceComplaints,
        displayName: "Grievance Complaint",
        description: "Manage complaint options for grievances",
        singularName: "Grievance Complaint",
        pluralName: "Grievance Complaints",
        orderByColumn: "sequence",
        loggingModule: "options.grievanceComplaint",
        requiredFields: ["name"],
        optionalFields: ["description", "siriusId", "sequence", "data"],
        supportsSequencing: true,
        requiredComponent: "grievance",
        fields: [
          { name: "icon", label: "Icon", inputType: "icon", required: false, showInTable: true, columnHeader: "Icon", columnWidth: "80px", dataField: true },
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., Wrongful Termination, Pay Dispute", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description of this complaint", showInTable: true, columnHeader: "Description" },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" }
        ]
      },
      "grievance-remedy": {
        table: optionsGrievanceRemedies,
        displayName: "Grievance Remedy",
        description: "Manage remedy options for grievances",
        singularName: "Grievance Remedy",
        pluralName: "Grievance Remedies",
        orderByColumn: "sequence",
        loggingModule: "options.grievanceRemedy",
        requiredFields: ["name"],
        optionalFields: ["description", "siriusId", "sequence", "data"],
        supportsSequencing: true,
        requiredComponent: "grievance",
        fields: [
          { name: "icon", label: "Icon", inputType: "icon", required: false, showInTable: true, columnHeader: "Icon", columnWidth: "80px", dataField: true },
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., Reinstatement, Back Pay", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description of this remedy", showInTable: true, columnHeader: "Description" },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" }
        ]
      },
      "grievance-role": {
        table: optionsGrievanceRoles,
        displayName: "Grievance Role",
        description: "Manage role options for grievances",
        singularName: "Grievance Role",
        pluralName: "Grievance Roles",
        orderByColumn: "sequence",
        loggingModule: "options.grievanceRole",
        requiredFields: ["name"],
        optionalFields: ["description", "siriusId", "sequence", "data"],
        supportsSequencing: true,
        requiredComponent: "grievance",
        fields: [
          { name: "icon", label: "Icon", inputType: "icon", required: false, showInTable: true, columnHeader: "Icon", columnWidth: "80px", dataField: true },
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., Grievant, Steward, Witness", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description of this role", showInTable: true, columnHeader: "Description" },
          { name: "permittedSystemRoleIds", label: "Permitted System Roles", inputType: "system-roles", required: false, helperText: "Only users holding one of these system roles can be assigned this grievance role. Leave empty to allow any user.", showInTable: false, dataField: true },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" }
        ]
      },
      "grievance-settlement-type": {
        table: optionsGrievanceSettlementType,
        displayName: "Grievance Settlement Type",
        description: "Manage settlement type options for grievances",
        singularName: "Grievance Settlement Type",
        pluralName: "Grievance Settlement Types",
        orderByColumn: "sequence",
        loggingModule: "options.grievanceSettlementType",
        requiredFields: ["name"],
        optionalFields: ["description", "siriusId", "sequence", "data"],
        supportsSequencing: true,
        requiredComponent: "grievance.settlement",
        fields: [
          { name: "icon", label: "Icon", inputType: "icon", required: false, showInTable: true, columnHeader: "Icon", columnWidth: "80px", dataField: true },
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., Monetary, Reinstatement, Backpay", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description of this settlement type", showInTable: true, columnHeader: "Description" },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" }
        ]
      },
      "worker-ban-type": {
        table: optionsWorkerBanType,
        displayName: "Worker Ban Type",
        description: "Ban types available on the worker bans page. Each type applies one or more ban behaviors (what the ban prohibits).",
        singularName: "Worker Ban Type",
        pluralName: "Worker Ban Types",
        orderByColumn: "name",
        loggingModule: "options.workerBanType",
        requiredFields: ["name"],
        optionalFields: ["description", "siriusId", "data"],
        supportsSequencing: false,
        requiredComponent: "dispatch",
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., Dispatch, Facility Ban", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description of this ban type", showInTable: true, columnHeader: "Description" },
          { name: "pluginIds", label: "Ban Behaviors", inputType: "worker-ban-plugins", required: true, helperText: "What a ban of this type prohibits. Bans of this type apply every selected behavior.", showInTable: false, dataField: true },
          { name: "defaultDurationDays", label: "Default duration (days)", inputType: "number", required: false, placeholder: "e.g., 7", helperText: "When set, new bans of this type pre-fill their end date to start date + this many days. Leave empty for no default (indefinite).", showInTable: true, columnHeader: "Default Duration", dataField: true },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" }
        ]
      },
      "note-type": {
        table: optionsNoteType,
        displayName: "Note Type",
        description: "Types available when staff add a note to a record. Each type declares which record types it applies to.",
        singularName: "Note Type",
        pluralName: "Note Types",
        orderByColumn: "name",
        loggingModule: "options.noteType",
        requiredFields: ["name"],
        optionalFields: ["description", "siriusId", "data"],
        supportsSequencing: false,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., Phone Call, Review", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description of this note type", showInTable: true, columnHeader: "Description" },
          // Choices come from the shared note-entity registry so this list and the
          // API's entity-type validation cannot drift.
          // Same key as the file-type list: what a type applies to is a context
          // id in both frameworks.
          { name: "contextIds", label: "Applies To", inputType: "multi-enum", required: true, helperText: "Record types that can use this note type.", showInTable: true, columnHeader: "Applies To", dataField: true, enumOptionsResolver: () => listEntityNoteContexts().map((c) => ({ value: c.id, label: c.recordLabel })) },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" }
        ]
      },
      "file-type": {
        table: optionsFileType,
        displayName: "File Type",
        description: "Types available when staff attach a file to a record. Each type declares which record types it applies to. Choosing a type is optional.",
        singularName: "File Type",
        pluralName: "File Types",
        orderByColumn: "name",
        loggingModule: "options.fileType",
        requiredFields: ["name"],
        optionalFields: ["description", "siriusId", "data"],
        supportsSequencing: false,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., Contract, Photo ID", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description of this file type", showInTable: true, columnHeader: "Description" },
          // Choices come from the entity-file context registry so this list and
          // the API's context validation cannot drift.
          { name: "contextIds", label: "Applies To", inputType: "multi-enum", required: true, helperText: "Record types that can use this file type.", showInTable: true, columnHeader: "Applies To", dataField: true, enumOptionsResolver: () => listEntityFileContexts().map((c) => ({ value: c.id, label: c.recordLabel })) },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" }
        ]
      },
      "skill": {
        table: optionsSkills,
        displayName: "Worker Skill",
        description: "Manage skills and qualifications that can be assigned to workers",
        singularName: "Worker Skill",
        pluralName: "Worker Skills",
        orderByColumn: "name",
        loggingModule: "options.skills",
        requiredFields: ["name"],
        optionalFields: ["description", "data"],
        supportsSequencing: false,
        requiredComponent: "worker.skills",
        fields: [
          { name: "icon", label: "Icon", inputType: "icon", required: false, showInTable: true, columnHeader: "Icon", dataField: true },
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., Welding, Plumbing, Electrical", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description of this skill", showInTable: true, columnHeader: "Description" }
        ]
      },
      "edls-task": {
        table: optionsEdlsTasks,
        displayName: "EDLS Task",
        description: "Manage tasks for the Employer Day Labor Scheduler",
        singularName: "EDLS Task",
        pluralName: "EDLS Tasks",
        orderByColumn: "name",
        loggingModule: "options.edlsTasks",
        bespokePath: "/config/edls/tasks",
        requiredFields: ["name", "departmentId"],
        optionalFields: ["siriusId", "data"],
        supportsSequencing: false,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Task name", showInTable: true, columnHeader: "Name" },
          { name: "departmentId", label: "Department", inputType: "select-options", required: true, showInTable: true, columnHeader: "Department", selectOptionsType: "department" },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" }
        ]
      },
      "edls-show-status": {
        table: optionsEdlsShowStatus,
        displayName: "EDLS Show Status",
        description: "Manage show statuses for EDLS sheets",
        singularName: "EDLS Show Status",
        pluralName: "EDLS Show Statuses",
        orderByColumn: "sequence",
        loggingModule: "options.edlsShowStatuses",
        requiredComponent: "edls",
        requiredFields: ["name"],
        optionalFields: ["siriusId", "sequence", "data"],
        supportsSequencing: true,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Show status name", showInTable: true, columnHeader: "Name" },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" }
        ]
      },
      "certification": {
        table: optionsCertifications,
        displayName: "Worker Certification",
        description: "Manage certification types that can be assigned to workers",
        singularName: "Worker Certification",
        pluralName: "Worker Certifications",
        orderByColumn: "name",
        loggingModule: "options.certifications",
        requiredFields: ["name"],
        optionalFields: ["siriusId", "data"],
        supportsSequencing: false,
        requiredComponent: "worker.certifications",
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Certification name", showInTable: true, columnHeader: "Name" },
          { name: "icon", label: "Icon", inputType: "icon", required: false, placeholder: "Select an icon", showInTable: true, columnHeader: "Icon", columnWidth: "80px", dataField: true },
          { name: "skills", label: "Auto-Grant Skills", inputType: "select-options", required: false, helperText: "Skills to automatically grant when this certification is active", showInTable: false, selectOptionsType: "skill", dataField: true },
          { name: "defaultDuration", label: "Default Duration (months)", inputType: "number", required: false, placeholder: "e.g., 12", helperText: "Default validity period in months", showInTable: true, columnHeader: "Duration", dataField: true },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" }
        ]
      },
      "worker-rating": {
        table: optionsWorkerRatings,
        displayName: "Worker Rating Type",
        description: "Manage rating types for evaluating workers. Ratings can have parent ratings to create a hierarchy.",
        singularName: "Worker Rating Type",
        pluralName: "Worker Rating Types",
        orderByColumn: "name",
        loggingModule: "options.workerRatings",
        requiredFields: ["name"],
        optionalFields: ["parent", "siriusId", "data"],
        supportsParent: true,
        requiredComponent: "worker.ratings",
        supportsSequencing: false,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., Quality, Attendance, Teamwork", showInTable: true, columnHeader: "Name" },
          { name: "parent", label: "Parent Rating", inputType: "select-self", required: false, helperText: "Select a parent to create a hierarchy", showInTable: true, columnHeader: "Parent" },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" }
        ]
      },
      "classification": {
        table: optionsClassifications,
        displayName: "Worker Classification",
        description: "Manage worker classification options",
        singularName: "Worker Classification",
        pluralName: "Worker Classifications",
        orderByColumn: "sequence",
        loggingModule: "options.classifications",
        requiredFields: ["name"],
        optionalFields: ["code", "siriusId", "sequence", "data"],
        supportsSequencing: true,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Classification name", showInTable: true, columnHeader: "Name" },
          { name: "code", label: "Code", inputType: "text", required: false, placeholder: "Short code", showInTable: true, columnHeader: "Code" },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" }
        ]
      },
      "industry": {
        table: optionsIndustry,
        displayName: "Industry",
        description: "Manage industry options for workers",
        singularName: "Industry",
        pluralName: "Industries",
        orderByColumn: "name",
        loggingModule: "options.industries",
        requiredFields: ["name"],
        optionalFields: ["code", "siriusId", "data"],
        supportsSequencing: false,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Industry name", showInTable: true, columnHeader: "Name" },
          { name: "code", label: "Code", inputType: "text", required: false, placeholder: "Short code", showInTable: true, columnHeader: "Code" },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" }
        ]
      },
      "comm-tag": {
        table: optionsCommTags,
        displayName: "Comm Tag",
        description: "Tags that can be applied to communications, scoped to specific comm media.",
        singularName: "Comm Tag",
        pluralName: "Comm Tags",
        orderByColumn: "name",
        loggingModule: "options.commTags",
        requiredFields: ["name"],
        optionalFields: ["description", "siriusId", "data"],
        supportsSequencing: false,
        fields: [
          { name: "icon", label: "Icon", inputType: "icon", required: false, placeholder: "Select an icon", showInTable: true, columnHeader: "Icon", columnWidth: "80px", dataField: true },
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Tag name", showInTable: true, columnHeader: "Name" },
          { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description", showInTable: true, columnHeader: "Description" },
          {
            name: "applicableCommTypes",
            label: "Applicable Comm Types",
            inputType: "multi-enum",
            required: false,
            helperText: "Restrict this tag to specific communication media. Leave empty to allow all.",
            showInTable: true,
            columnHeader: "Applies To",
            dataField: true,
            enumOptions: bulkMediumEnum.enumValues.map((v) => ({
              value: v,
              label: v === "sms" ? "SMS" : v === "email" ? "Email" : v === "inapp" ? "In-App" : v === "postal" ? "Postal" : v
            }))
          },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" }
        ]
      },
      "worker-relation-type": {
        table: optionsWorkerRelationType,
        displayName: "Worker Relationship Type",
        description: "Manage relationship types used between workers (e.g. spouse, parent, sibling).",
        singularName: "Worker Relationship Type",
        pluralName: "Worker Relationship Types",
        orderByColumn: "name",
        loggingModule: "options.workerRelationType",
        requiredFields: ["name"],
        optionalFields: ["siriusId", "description", "data"],
        requiredComponent: "worker.relations",
        supportsSequencing: false,
        fields: [
          { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., Spouse, Parent, Sibling", showInTable: true, columnHeader: "Name" },
          { name: "icon", label: "Icon", inputType: "icon", required: false, placeholder: "Select an icon", showInTable: true, columnHeader: "Icon", columnWidth: "80px", dataField: true },
          { name: "description", label: "Description", inputType: "text", required: false, placeholder: "Short description of this relationship type", showInTable: true, columnHeader: "Description" },
          { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "External ID", showInTable: true, columnHeader: "Sirius ID" }
        ]
      }
    };
    unifiedOptionsLoggingConfig = defineLoggingConfig({
      module: "options",
      // One storage over every options table: the type argument names which.
      table: (args) => {
        const metadata = optionsMetadata[args[0]];
        return metadata ? getTableName(metadata.table) : void 0;
      },
      methods: {
        create: {
          getEntityId: (args) => args[1]?.name || `new ${args[0]}`,
          metadataEntityId: (_args, result) => result?.id
        },
        update: {
          getEntityId: (args) => args[1],
          before: async (args, storage) => storage.get(args[0], args[1])
        },
        delete: {
          getEntityId: (args) => args[1],
          before: async (args, storage) => storage.get(args[0], args[1])
        }
      }
    });
  }
});

export {
  registerEntityFileContext,
  getEntityFileContext,
  listEntityFileContexts,
  init_registry2 as init_registry,
  registerEntityNoteContext,
  getEntityNoteContext,
  listEntityNoteContexts,
  init_registry as init_registry2,
  validate,
  fieldsToJsonSchema,
  resolveFieldChoices,
  optionsMetadata,
  unifiedOptionsLoggingConfig,
  createUnifiedOptionsStorage,
  init_unified_options
};
