/**
 * Settings that other components add to webclient vendor connections. A
 * contributor only defines the fields; this kind shows them on the connection
 * form, checks them on save and keeps them at `data.<namespace>.<name>`.
 * Saved values are left in place while the contributor is switched off.
 */
import { alterHooks } from "@shared/alter";
import type { PluginConfigEnvelopeField } from "../_core";

export type WcVendorContributedField = Pick<
  PluginConfigEnvelopeField,
  "name" | "label" | "description" | "minimum" | "maximum" | "step"
> & {
  /** A `step` of 1 on a number means whole numbers only. */
  type: "string" | "number" | "boolean";
};

export interface WcVendorFieldContribution {
  namespace: string;
  fields: readonly WcVendorContributedField[];
}

export const wcVendorConfigFieldsHook = alterHooks.declareSync<
  readonly WcVendorFieldContribution[],
  { readonly pluginId: string; readonly operations: readonly string[] }
>({
  id: "wc-vendors.config-fields",
  description: "Add settings to webclient vendor connections",
  semantics: "Return the list with any added field definitions; all fields are optional. Read nothing and write nothing.",
});

type Bag = Record<string, unknown>;
const bag = (value: unknown): Bag =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Bag) : {};

/** The added fields of one vendor. `key` is the field's name in the flat form and API shape. */
function addedFields(pluginId: string, operations: readonly string[]) {
  // Startup closes the registry before serving; before that there are no contributors.
  if (!alterHooks.isClosed()) return [];
  return alterHooks
    .runSync(wcVendorConfigFieldsHook, [], { pluginId, operations })
    .flatMap(({ namespace, fields }) => fields.map((field) => ({ namespace, field, key: `${namespace}.${field.name}` })));
}

export function addedEnvelopeFields(pluginId: string, operations: readonly string[]): PluginConfigEnvelopeField[] {
  return addedFields(pluginId, operations).map(({ field, key }) => ({ ...field, name: key }));
}

/** The value being saved: the flat field when sent, else what `data` already holds. */
function submitted(input: Bag, namespace: string, name: string, key: string): unknown {
  return input[key] !== undefined ? input[key] : bag(bag(input.data)[namespace])[name];
}

const blank = (value: unknown) => value === undefined || value === null || value === "";

/** Why added values may not be saved, one message per field. */
export function addedFieldErrors(pluginId: string, operations: readonly string[], input: Bag) {
  return addedFields(pluginId, operations).flatMap(({ namespace, field, key }) => {
    const value = submitted(input, namespace, field.name, key);
    if (blank(value)) return [];
    let problem: string | undefined;
    if (typeof value !== field.type) problem = `must be a ${field.type}`;
    else if (typeof value === "number") {
      if (!Number.isFinite(value) || (field.step === 1 && !Number.isInteger(value))) problem = "must be a whole number";
      else if (field.minimum !== undefined && value < field.minimum) problem = `must be at least ${field.minimum}`;
      else if (field.maximum !== undefined && value > field.maximum) problem = `must be at most ${field.maximum}`;
    }
    return problem ? [{ key, message: `${field.label} ${problem}` }] : [];
  });
}

/** Moves the flat values into `data`; a blank one removes the setting. */
export function storeAddedFields(pluginId: string, operations: readonly string[], input: Bag, data: Bag): void {
  for (const { namespace, field, key } of addedFields(pluginId, operations)) {
    if (input[key] === undefined) continue;
    const group = { ...bag(data[namespace]) };
    if (blank(input[key])) delete group[field.name];
    else group[field.name] = input[key];
    if (Object.keys(group).length) data[namespace] = group;
    else delete data[namespace];
  }
}

/** The saved values, in the flat shape the form reads. */
export function liftAddedFields(pluginId: string, operations: readonly string[], data: Bag): Bag {
  return Object.fromEntries(addedFields(pluginId, operations).flatMap(({ namespace, field, key }) => {
    const value = bag(data[namespace])[field.name];
    return value === undefined ? [] : [[key, value]];
  }));
}
