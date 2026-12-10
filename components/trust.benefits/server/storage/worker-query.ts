import { workerFilterNormalizationHook } from "../../../../server/storage/workers/query-extensions";
import { normalizeBenefitWorkerFilters } from "../../shared/worker-benefit-role-filters";
import { workerExportPlanHook } from "../../../../server/modules/workers/export-extensions";
import { sql, type SQL } from "drizzle-orm";
import { alterHooks } from "../../../../shared/alter";
import {
  workerPopulationHook,
  workerQueryColumnsHook,
  type WorkerQueryContext,
} from "../../../../server/storage/workers/query-extensions";

function periodValue(period: string): number {
  const [year, month] = period.split("-").map(Number);
  return year * 12 + month;
}

function benefitPredicates({ params, window: benefitWindow }: WorkerQueryContext): SQL {
  const { benefitId, isSubscriber, isDependent, subscriberSinceFrom,
    subscriberSinceThrough, dependentSinceFrom, dependentSinceThrough } = params;
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  const selectedBenefits = params.benefitIds?.length ? params.benefitIds : benefitId && benefitId !== "all" ? [benefitId] : [];
  const benefitCondition = selectedBenefits.length
    ? sql`AND EXISTS (
        SELECT 1 FROM trust_wmb wmb
        WHERE wmb.worker_id = w.id
        AND wmb.benefit_id IN (${sql.join(selectedBenefits.map(id => sql`${id}`), sql`, `)})
        ${benefitWindow ? sql`
          ${benefitWindow.fromMonth ? sql`AND (wmb.year, wmb.month) >= (${Number(benefitWindow.fromMonth.slice(0, 4))}, ${Number(benefitWindow.fromMonth.slice(5, 7))})` : sql``}
          ${benefitWindow.throughMonth ? sql`AND (wmb.year, wmb.month) <= (${Number(benefitWindow.throughMonth.slice(0, 4))}, ${Number(benefitWindow.throughMonth.slice(5, 7))})` : sql``}
        ` : sql`AND wmb.month = ${currentMonth} AND wmb.year = ${currentYear}`}
      )`
    : sql``;

  // EXISTS preserves one row per worker. "No" means an explicit false
  // summary value; a missing summary row must not count as false.
  const roleFilterEnabled =
    (isSubscriber === "yes" || isSubscriber === "no") ||
    (isDependent === "yes" || isDependent === "no") ||
    subscriberSinceFrom !== undefined ||
    subscriberSinceThrough !== undefined ||
    dependentSinceFrom !== undefined ||
    dependentSinceThrough !== undefined;
  const roleSubscriberCondition =
    isSubscriber === "yes" || isSubscriber === "no"
      ? sql`AND wbrh.subscriber = ${isSubscriber === "yes"}`
      : sql``;
  const roleDependentCondition =
    isDependent === "yes" || isDependent === "no"
      ? sql`AND wbrh.dependent = ${isDependent === "yes"}`
      : sql``;
  const subscriberPeriod = sql`wbrh.subscriber_year * 12 + wbrh.subscriber_month`;
  const dependentPeriod = sql`wbrh.dependent_year * 12 + wbrh.dependent_month`;
  const subscriberSinceCondition = sql`
    ${subscriberSinceFrom !== undefined
      ? sql`AND ${subscriberPeriod} >= ${periodValue(subscriberSinceFrom)}`
      : sql``}
    ${subscriberSinceThrough !== undefined
      ? sql`AND ${subscriberPeriod} <= ${periodValue(subscriberSinceThrough)}`
      : sql``}
  `;
  const dependentSinceCondition = sql`
    ${dependentSinceFrom !== undefined
      ? sql`AND ${dependentPeriod} >= ${periodValue(dependentSinceFrom)}`
      : sql``}
    ${dependentSinceThrough !== undefined
      ? sql`AND ${dependentPeriod} <= ${periodValue(dependentSinceThrough)}`
      : sql``}
  `;
  const roleCondition = roleFilterEnabled
    ? sql`AND EXISTS (
        SELECT 1
        FROM worker_benefit_role_history_denorm wbrh
        WHERE wbrh.worker_id = w.id
        ${roleSubscriberCondition}
        ${roleDependentCondition}
        ${subscriberSinceCondition}
        ${dependentSinceCondition}
      )`
    : sql``;
  return sql`${benefitCondition} ${roleCondition}`;
}

function benefitColumns({ params }: WorkerQueryContext): SQL {
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  return params.includeBenefits !== false
    ? sql`
        COALESCE(
          (
            SELECT json_agg(DISTINCT bt.name)
            FROM trust_wmb wmb
            INNER JOIN trust_benefits tb ON wmb.benefit_id = tb.id
            INNER JOIN options_trust_benefit_type bt ON tb.benefit_type = bt.id
            WHERE wmb.worker_id = w.id
              AND tb.is_active = true
              AND wmb.month = ${currentMonth}
              AND wmb.year = ${currentYear}
          ),
          '[]'::json
        ) as benefit_types,
        COALESCE(
          (
            SELECT json_agg(DISTINCT wmb.benefit_id)
            FROM trust_wmb wmb
            INNER JOIN trust_benefits tb ON wmb.benefit_id = tb.id
            WHERE wmb.worker_id = w.id
              AND tb.is_active = true
              AND wmb.month = ${currentMonth}
              AND wmb.year = ${currentYear}
          ),
          '[]'::json
        ) as benefit_ids,
        COALESCE(
          (
            SELECT json_agg(obj ORDER BY seq NULLS LAST, nm)
            FROM (
              SELECT DISTINCT
                jsonb_build_object(
                  'id', tb.id,
                  'name', tb.name,
                  'typeName', bt.name,
                  'typeIcon', bt.data->>'icon',
                  'color', color_option.color
                ) AS obj,
                bt.sequence AS seq,
                tb.name AS nm
              FROM trust_wmb wmb
              INNER JOIN trust_benefits tb ON wmb.benefit_id = tb.id
              INNER JOIN options_trust_benefit_type bt ON tb.benefit_type = bt.id
              LEFT JOIN options_color color_option ON tb.color_option_id = color_option.id
              WHERE wmb.worker_id = w.id
                AND tb.is_active = true
                AND tb.show_on_worker_list = true
                AND wmb.month = ${currentMonth}
                AND wmb.year = ${currentYear}
            ) sub
          ),
          '[]'::json
        ) as benefits`
    : sql`
        '[]'::json as benefit_types,
        '[]'::json as benefit_ids,
        '[]'::json as benefits`;
}

export function registerWorkerBenefitQueries(): void {
  alterHooks.registerSync(workerExportPlanHook, {
    id: "trust-benefits.worker-export", component: "trust.benefits", priority: 0,
    description: "Offer current benefit names only when this export requests them", metadata: {},
    alter: (plan, { input }) => {
      const requested = Reflect.get(input, "includeBenefits");
      const include = requested === true || requested === "true";
      return {
        columns: include ? [...plan.columns, {
          header: "Current Benefits",
          format: record => {
            const benefits = Reflect.get(record, "benefits") || [];
            if (!Array.isArray(benefits)) throw new Error("Worker export requires prepared benefit records");
            return benefits.filter(benefit => benefit && typeof benefit === "object" && Reflect.get(benefit, "name"))
              .map(benefit => String(Reflect.get(benefit, "name"))).join("; ");
          },
        }] : plan.columns,
        workerQuery: { ...plan.workerQuery, includeBenefits: include },
      };
    },
  });
  alterHooks.registerSync(workerFilterNormalizationHook, {
    id: "trust-benefits.worker-filter-normalization", component: "trust.benefits", priority: 0,
    description: "Validate benefit selections and retained worker role restrictions", metadata: {},
    alter: (result, { input }) => {
      if (result.error) return result;
      try { return { filters: { ...result.filters, ...normalizeBenefitWorkerFilters(input) } }; }
      catch (error) {
        return { ...result, error: error instanceof Error ? error.message : "Invalid benefit filters" };
      }
    },
  });
  alterHooks.register(workerPopulationHook, {
    id: "trust.benefits.worker-population", component: "trust.benefits", priority: 0,
    description: "Apply benefit and retained role-history predicates without changing row grain", metadata: {},
    alter: (condition, context) => sql`${condition} ${benefitPredicates(context)}`,
  });
  alterHooks.register(workerQueryColumnsHook, {
    id: "trust.benefits.worker-columns", component: "trust.benefits", priority: 0,
    description: "Add current benefit projections on the existing selected worker rows", metadata: {},
    alter: (projections, context) => [...projections, benefitColumns(context)],
  });
}
