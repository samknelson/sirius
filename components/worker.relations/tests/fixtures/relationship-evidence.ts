import type pg from "pg";
import { invalidateTableExists } from "../../../../server/storage/utils";
export { readRelationships as readEvidence } from "../../server/storage/relationship-evidence";

export async function reset(pool: pg.Pool) {
  await pool.query(`
    DROP TABLE IF EXISTS worker_relations, options_worker_relation_type;
    CREATE TABLE worker_relations(id varchar PRIMARY KEY, worker_1 varchar, worker_2 varchar, relation_type varchar,
      start_ymd date, end_ymd date);
    CREATE TABLE options_worker_relation_type(id varchar PRIMARY KEY, name varchar, sirius_id varchar);
    INSERT INTO options_worker_relation_type(id,name) VALUES ('child-type','Child'),('spouse-type','Spouse');
    INSERT INTO worker_relations VALUES
      ('old','subscriber','child','child-type','2019-01-01','2020-01-01'),
      ('spouse-rel','subscriber','spouse','spouse-type',null,null),
      ('other','another-subscriber','child','child-type',null,null);
  `);
  invalidateTableExists("worker_relations");
  invalidateTableExists("options_worker_relation_type");
}
export async function dropTypes(pool: pg.Pool) {
  await pool.query("DROP TABLE options_worker_relation_type");
  invalidateTableExists("options_worker_relation_type");
}
export async function dropRelations(pool: pg.Pool) {
  await pool.query("DROP TABLE worker_relations");
  invalidateTableExists("worker_relations");
}
