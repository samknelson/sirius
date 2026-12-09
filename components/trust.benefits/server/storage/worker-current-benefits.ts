import { defineStorage } from "../../../../server/storage/registry";
import { sql } from "drizzle-orm";
import { getClient } from "../../../../server/storage/transaction-context";

export interface WorkerCurrentBenefits {
  workerId: string;
  benefits: Array<{ id: string; name: string; typeName: string | null; typeIcon: string | null; color: string | null; employerName: string | null }>;
}

export function createWorkerCurrentBenefitsStorage() {
  return {
    async getCurrent(month?: number, year?: number): Promise<WorkerCurrentBenefits[]> {
      const client = getClient();
      const now = new Date();
      const currentMonth = month ?? (now.getMonth() + 1);
      const currentYear = year ?? now.getFullYear();

      const result = await client.execute(sql`
        SELECT 
          w.id as worker_id,
          COALESCE(
            (
              SELECT json_agg(benefit_data ORDER BY type_seq NULLS LAST, benefit_name)
              FROM (
                SELECT DISTINCT ON (tb.id, e.id)
                  jsonb_build_object(
                    'id', tb.id,
                    'name', tb.name,
                    'typeName', tbt.name,
                    'typeIcon', tbt.data->>'icon',
                    'color', color_option.color,
                    'employerName', e.name
                  ) as benefit_data,
                  tbt.sequence as type_seq,
                  tb.name as benefit_name
                FROM trust_wmb wmb
                INNER JOIN trust_benefits tb ON wmb.benefit_id = tb.id
                LEFT JOIN options_trust_benefit_type tbt ON tb.benefit_type = tbt.id
                LEFT JOIN options_color color_option ON tb.color_option_id = color_option.id
                LEFT JOIN employers e ON wmb.employer_id = e.id
                WHERE wmb.worker_id = w.id
                  AND wmb.month = ${currentMonth}
                  AND wmb.year = ${currentYear}
                ORDER BY tb.id, e.id
              ) benefit_rows
            ),
            '[]'::json
          ) as benefits
        FROM workers w
      `);

      return result.rows.map((row: any) => ({
        workerId: row.worker_id,
        benefits: Array.isArray(row.benefits) ? row.benefits : [],
      }));
    },
  };
}

export const workerCurrentBenefitsStorage = defineStorage({
  name: "workerCurrentBenefits",
  build: () => createWorkerCurrentBenefitsStorage(),
});
