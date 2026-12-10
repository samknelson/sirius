import { z } from "zod";
export const ELIGIBILITY_PHASES = ["start", "continue"] as const;
export const bulkCreateSchema = z.object({
  pluginId: z.string().min(1), policy: z.string().min(1),
  benefits: z.array(z.string().min(1)).min(1),
  phases: z.array(z.enum(ELIGIBILITY_PHASES)).min(1),
  data: z.record(z.unknown()).optional().default({}),
  name: z.string().nullable().optional(), enabled: z.boolean().optional().default(false),
  ordering: z.number().int().optional().default(0),
  overwrite: z.boolean().optional().default(false),
  combinePhases: z.boolean().optional().default(false),
});
export const mergePhasesSchema = z.object({ pluginId: z.string().min(1), policy: z.string().min(1) });
export const bulkSettingsSchema = z.object({
  ids: z.array(z.string().min(1)).min(1),
  data: z.record(z.unknown()).optional().default({}),
  enabled: z.boolean().optional(),
  phases: z.array(z.enum(ELIGIBILITY_PHASES)).min(1).optional(),
});
