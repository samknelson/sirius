import { sql } from "drizzle-orm";
import { alterHooks } from "@shared/alter";
import { workerPopulationHook } from "../../../../server/storage/workers/query-extensions";

export function registerWorkerQuery() {
  alterHooks.registerSync(workerPopulationHook, {
    id: "cardcheck.member-status-filter", component: "cardcheck", priority: 0, metadata: {},
    description: "Apply the directory's explicit member-status selection",
    alter: (query, { params }) => {
      const ids = params.memberStatusIds?.length ? params.memberStatusIds
        : params.memberStatusId && params.memberStatusId !== "all" ? [params.memberStatusId] : [];
      if (!ids.length) return query;
      return sql`${query} AND (
        ${ids.includes("none") ? sql`NOT EXISTS (SELECT 1 FROM worker_msh_denorm wmd WHERE wmd.worker_id = w.id)` : sql`false`}
        OR EXISTS (SELECT 1 FROM worker_msh_denorm wmd WHERE wmd.worker_id = w.id
          AND wmd.ms_id IN (${sql.join(ids.map(id => sql`${id}`), sql`, `)}))
      )`;
    },
  });
}
