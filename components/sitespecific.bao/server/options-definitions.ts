import {
  optionsBaoCobraStatus, optionsBaoCobraQualifyingEvent, optionsBaoCaseStatus,
  optionsBaoCaseType, optionsBaoCaseResolution, optionsBaoAppealDenialReason,
  optionsSitespecificBaoNotesTagTypes, optionsSitespecificBaoNotesTags,
} from "@shared/schema";
import type { OptionsTableMetadata, OptionsTypeName } from "../../../server/storage/unified-options";

declare module "../../../server/storage/unified-options" {
  interface OptionsTypeNames {
    "bao-cobra-status": true;
    "bao-cobra-qualifying-event": true;
    "bao-case-status": true;
    "bao-case-type": true;
    "bao-case-resolution": true;
    "bao-appeal-denial-reason": true;
    "bao-notes-tag-type": true;
    "bao-notes-tag": true;
  }
}

export const baoOptionsDefinitions = {
  "bao-cobra-status": {
    table: optionsBaoCobraStatus,
    displayName: "COBRA Status Options",
    description: "Manage status options for COBRA cases",
    singularName: "Status Option",
    pluralName: "Status Options",
    orderByColumn: "sequence" as const,
    loggingModule: "options.baoCobraStatus",
    requiredFields: ["name"],
    optionalFields: ["description", "closed", "sequence", "data"],
    supportsSequencing: true,
    requiredComponent: "sitespecific.bao",
    fields: [
      { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., New, Enrolled, Closed", showInTable: true, columnHeader: "Name" },
      { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description of this status", showInTable: true, columnHeader: "Description" },
      { name: "closed", label: "Closed", inputType: "checkbox", required: false, helperText: "Marks whether a case in this status is closed (no longer active)", showInTable: true, columnHeader: "Closed" },
    ],
  },
  "bao-cobra-qualifying-event": {
    table: optionsBaoCobraQualifyingEvent,
    displayName: "COBRA Qualifying Event Options",
    description: "Manage qualifying event options for COBRA cases",
    singularName: "Qualifying Event",
    pluralName: "Qualifying Events",
    orderByColumn: "sequence" as const,
    loggingModule: "options.baoCobraQualifyingEvent",
    requiredFields: ["name"],
    optionalFields: ["description", "sequence", "data"],
    supportsSequencing: true,
    requiredComponent: "sitespecific.bao",
    fields: [
      { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., Low Hours, Age Out, Death, Divorce", showInTable: true, columnHeader: "Name" },
      { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description of this qualifying event", showInTable: true, columnHeader: "Description" },
    ],
  },
  "bao-case-status": {
    table: optionsBaoCaseStatus,
    displayName: "BAO Case Statuses",
    description: "Statuses for BAO cases. Closed statuses move cases to history.",
    singularName: "Case Status",
    pluralName: "Case Statuses",
    orderByColumn: "sequence" as const,
    loggingModule: "options.baoCaseStatus",
    requiredFields: ["name", "caseTypeId"],
    optionalFields: ["description", "closed", "sequence", "durationDays", "workflowStep", "defaultResolutionId", "lapseStatusId", "requiresOutreachNote", "data"],
    supportsSequencing: true,
    requiredComponent: "sitespecific.bao",
    fields: [
      { name: "name", label: "Name", inputType: "text", required: true, showInTable: true, columnHeader: "Name" },
      { name: "description", label: "Description", inputType: "textarea", required: false, showInTable: true, columnHeader: "Description" },
      { name: "caseTypeId", label: "Case type", inputType: "select-options", selectOptionsType: "bao-case-type", required: true, showInTable: true, columnHeader: "Case type" },
      { name: "closed", label: "Closed", inputType: "checkbox", required: false, helperText: "Closed cases appear in Historical views and require resolution details", showInTable: true, columnHeader: "Closed" },
      { name: "defaultResolutionId", label: "Default resolution when closed", inputType: "select-options", selectOptionsType: "bao-case-resolution", required: false, helperText: "For closed statuses, choose the resolution applied when a case moves here automatically", showInTable: false },
      { name: "durationDays", label: "Duration (days)", inputType: "number", min: 1, required: false, helperText: "Sets the case deadline this many days after entering this status", showInTable: true, columnHeader: "Duration" },
      { name: "lapseStatusId", label: "When deadline lapses, move to", inputType: "select-options", selectOptionsType: "bao-case-status", selectOptionsMatchField: "caseTypeId", selectOptionsExcludeEditing: true, selectOptionsRequireClosedDefault: true, required: false, showInTable: true, columnHeader: "Lapse status" },
    ],
  },
  "bao-case-type": {
    table: optionsBaoCaseType,
    displayName: "BAO Case Types",
    description: "Workflow types for BAO cases.",
    singularName: "Case Type",
    pluralName: "Case Types",
    orderByColumn: "sequence" as const,
    loggingModule: "options.baoCaseType",
    requiredFields: ["name", "workflowCode"],
    optionalFields: ["description", "sequence", "data"],
    supportsSequencing: true,
    requiredComponent: "sitespecific.bao",
    fields: [
      { name: "name", label: "Name", inputType: "text", required: true, showInTable: true, columnHeader: "Name" },
      { name: "workflowCode", label: "Workflow code", inputType: "enum", required: true, showInTable: true, columnHeader: "Workflow", enumOptions: [{ value: "general", label: "General" }, { value: "benefit_appeal", label: "Benefit Appeal" }] },
      { name: "description", label: "Description", inputType: "textarea", required: false, showInTable: true, columnHeader: "Description" },
    ],
  },
  "bao-case-resolution": {
    table: optionsBaoCaseResolution,
    displayName: "BAO Case Resolutions",
    description: "Resolution outcomes required when BAO cases are closed.",
    singularName: "Case Resolution",
    pluralName: "Case Resolutions",
    orderByColumn: "sequence" as const,
    loggingModule: "options.baoCaseResolution",
    requiredFields: ["name"],
    optionalFields: ["description", "sequence", "data"],
    supportsSequencing: true,
    requiredComponent: "sitespecific.bao",
    fields: [
      { name: "name", label: "Name", inputType: "text", required: true, showInTable: true, columnHeader: "Name" },
      { name: "description", label: "Description", inputType: "textarea", required: false, showInTable: true, columnHeader: "Description" },
    ],
  },
  "bao-appeal-denial-reason": {
    table: optionsBaoAppealDenialReason,
    displayName: "Appeal Denial Reasons",
    description: "Reasons used when a Benefit Appeal is automatically denied.",
    singularName: "Appeal Denial Reason",
    pluralName: "Appeal Denial Reasons",
    orderByColumn: "sequence" as const,
    loggingModule: "options.baoAppealDenialReason",
    requiredFields: ["name"],
    optionalFields: ["description", "sequence", "data"],
    supportsSequencing: true,
    requiredComponent: "sitespecific.bao",
    fields: [
      { name: "name", label: "Name", inputType: "text", required: true, showInTable: true, columnHeader: "Name" },
      { name: "description", label: "Description", inputType: "textarea", required: false, showInTable: true, columnHeader: "Description" },
      { name: "benefitId", label: "Benefit whose eligibility checks are exempted on approval", inputType: "select-options", required: false, dataField: true, selectOptionsEndpoint: "/api/trust-benefits", showInTable: false },
      { name: "spdCitation", label: "SPD citation", inputType: "textarea", required: false, dataField: true, showInTable: false },
    ],
  },
  "bao-notes-tag-type": {
    table: optionsSitespecificBaoNotesTagTypes,
    displayName: "Note Tag Types",
    description: "Categories that organize note tags. Each note tag belongs to one tag type.",
    singularName: "Note Tag Type",
    pluralName: "Note Tag Types",
    orderByColumn: "sequence" as const,
    loggingModule: "options.baoNotesTagTypes",
    requiredFields: ["name"],
    optionalFields: ["description", "sequence", "data"],
    supportsSequencing: true,
    requiredComponent: "sitespecific.bao",
    fields: [
      { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., Department, Priority", showInTable: true, columnHeader: "Name" },
      { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description of this tag type", showInTable: true, columnHeader: "Description" },
    ],
  },
  "bao-notes-tag": {
    table: optionsSitespecificBaoNotesTags,
    displayName: "Note Tags",
    description: "Tags staff can attach to notes, organized under tag types.",
    singularName: "Note Tag",
    pluralName: "Note Tags",
    orderByColumn: "sequence" as const,
    loggingModule: "options.baoNotesTags",
    requiredFields: ["name", "tagTypeId"],
    optionalFields: ["description", "sequence", "data"],
    supportsSequencing: true,
    requiredComponent: "sitespecific.bao",
    fields: [
      { name: "name", label: "Name", inputType: "text", required: true, placeholder: "e.g., Urgent, Billing", showInTable: true, columnHeader: "Name" },
      { name: "tagTypeId", label: "Tag Type", inputType: "select-options", required: true, selectOptionsType: "bao-notes-tag-type", helperText: "The tag type this tag is organized under", showInTable: true, columnHeader: "Tag Type" },
      { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description of this tag", showInTable: true, columnHeader: "Description" },
    ],
  },
} satisfies Partial<Record<OptionsTypeName, OptionsTableMetadata<any>>>;
