import type { TrustProviderEdiPlugin, TrustProviderEdiContext } from "./registry";
import { effectiveBenefitSiriusIds, resolveBenefitIds, ymdCompact } from "./base";
import { loadTerminationCandidates, type TerminationCandidate } from "./termination-population";
import { readTerminationPolicy, terminationProperties } from "./termination-policy";
import { EDI_FAMILY_FIELD, type EdiFamilyIdentity, type EdiMemberFamilies } from "./family-order";

/**
 * Stamp each row with its family (subscriber, benefit, role, dependent) so the
 * file can keep families together. Rows a carrier builds outside the shared
 * member units carry no identity and keep their generation position.
 */
function stampFamilies(
  rows: Array<Record<string, unknown>>, families: EdiMemberFamilies,
  excluded: ReadonlySet<string>, termination: boolean,
): Array<Record<string, unknown>> {
  return rows.map(row => {
    const family = families.get(String(row.pk ?? ""));
    if (!family) return row;
    const familyWmbId = String(row.pk).split(":")[0];
    const identity: EdiFamilyIdentity = {
      ...family, termination,
      ...(family.role === "dependent" && excluded.has(familyWmbId) ? { subscriberOmitted: true } : {}),
    };
    return { ...row, [EDI_FAMILY_FIELD]: identity };
  });
}

/**
 * Compose once at registration. The carrier still owns its layout and all
 * demographic/COBRA/QMSCO mappings. Historical batches contain one covered
 * month at a time so supplemental medical lookups cannot borrow today's plan.
 */
export function withMembershipLifecycle(plugin: TrustProviderEdiPlugin): TrustProviderEdiPlugin {
  if (!plugin.benefitSiriusIds?.length) return plugin; // Local 11 hours excluded.
  const getKeys = plugin.getPrimaryKeys!;
  const process = plugin.processBatch.bind(plugin);
  const columns = plugin.getColumns.bind(plugin);
  const populations = new WeakMap<TrustProviderEdiContext, Map<string, TerminationCandidate>>();
  async function population(ctx: TrustProviderEdiContext) {
    if (plugin.omitsTerminations) return new Map<string, TerminationCandidate>();
    const policy = ctx.terminationPolicy ?? readTerminationPolicy(ctx.configData);
    if (!policy.subscribers && !policy.dependents) return new Map<string, TerminationCandidate>();
    const cached = populations.get(ctx);
    if (cached) return cached;
    const benefits = await resolveBenefitIds(ctx, effectiveBenefitSiriusIds(ctx, plugin.benefitSiriusIds!));
    const candidates = await loadTerminationCandidates(ctx, benefits);
    const map = new Map(candidates.map(c => [`termination:${c.eventId}`, c]));
    populations.set(ctx, map);
    return map;
  }
  const wrapped: TrustProviderEdiPlugin = {
    ...plugin,
    inputSchema: {
      ...plugin.inputSchema, type: "object",
      properties: { ...plugin.inputSchema?.properties, ...terminationProperties },
      description: [plugin.inputSchema?.description,
        "All subscriber/dependent termination combinations are supported for generation. Each enabled role includes evidenced ended people; active membership is unchanged.",
        "Existing carrier status mappings are preserved. Generation does not establish carrier acceptance of these fields.",
        "Save run parameters before generating. Both flags off selects omission mode. Saving invalidates previous output; regeneration is required.",
      ].filter(Boolean).join(" "),
    },
    getColumns: () => [
      ...columns(),
      { id: "terminationRole", header: "Termination role", type: "string", width: 130 },
      { id: "terminationEnd", header: "Last covered date", type: "string", width: 130 },
      { id: "terminationEvidence", header: "Termination evidence", type: "string", width: 160 },
    ],
    async getPrimaryKeys(ctx) {
      populations.delete(ctx); // every regeneration re-evaluates authoritative history
      const terms = await population(ctx);
      return [...await getKeys(ctx), ...terms.keys()];
    },
    async processBatch(keys, ctx) {
      // Keep parameter validation even for active-only batches.
      if (!ctx.terminationPolicy) readTerminationPolicy(ctx.configData);
      const active = keys.filter(k => !k.startsWith("termination:"));
      const activeFamilies: EdiMemberFamilies = new Map();
      const omitted = new Set<string>();
      const rows = active.length
        ? stampFamilies(await process(active, {
          ...ctx, memberFamilies: activeFamilies,
          excludedMemberKeys: ctx.excludedMemberKeys ?? omitted,
          runWarnings: ctx.runWarnings,
        }), activeFamilies, ctx.excludedMemberKeys ?? omitted, false)
        : [];
      const termKeys = keys.filter(k => k.startsWith("termination:"));
      if (!termKeys.length) return rows;
      const terms = await population(ctx);
      const groups = new Map<string, TerminationCandidate[]>();
      for (const key of termKeys) {
        const candidate = terms.get(key);
        if (!candidate) throw new Error("Termination population changed. Regenerate this report.");
        const group = groups.get(candidate.end) ?? [];
        group.push(candidate);
        groups.set(candidate.end, group);
      }
      for (const [end, candidates] of groups) {
        const excludedMemberKeys = new Set<string>();
        const memberFamilies: EdiMemberFamilies = new Map();
        const historical = stampFamilies(await process(
          [...new Set(candidates.map(c => c.familyWmbId))],
          {
            ...ctx, input: { ...ctx.input, asOfDate: end }, excludedMemberKeys, memberFamilies,
            runWarnings: ctx.runWarnings,
          },
        ), memberFamilies, excludedMemberKeys, true);
        const byKey = new Map(historical.map(r => [String(r.pk), r]));
        for (const candidate of candidates) {
          if (excludedMemberKeys.has(candidate.rowKey)) continue;
          const row = byKey.get(candidate.rowKey);
          if (!row) throw new Error(`Termination event ${candidate.eventId}: carrier member row could not be reconstructed. No file should be delivered.`);
          rows.push({
            ...row,
            pk: `term:${candidate.benefitId}:${candidate.workerId}:${candidate.familyWmbId}:${candidate.end}`,
            coverageStart: ymdCompact(candidate.start),
            coverageEnd: ymdCompact(candidate.end),
            terminationRole: candidate.role, terminationEnd: candidate.end,
            terminationEvidence: candidate.evidence,
          });
        }
      }
      return rows;
    },
  };
  // Without termination rows there are no termination parameters or columns.
  if (plugin.omitsTerminations) {
    return { ...wrapped, inputSchema: plugin.inputSchema, getColumns: columns };
  }
  return wrapped;
}
