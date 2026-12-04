---
name: Worker Sirius ID model
description: Owner decision on how workers.sirius_id is assigned across all sites (adopted from BAO during the bao-stg merge).
---

**Rule:** `workers.sirius_id` is an application-defined string: nullable, unique, varchar, the same model as every other table's sirius_id. The database assigns a sequential value only where a site explicitly sets `worker_sirius_id_authority = 's2'`. With the variable absent, new workers get no ID by design.

**Why:** On 2026-12-02 the owner said sequential numbering for all workers "was always a mistake" and chose BAO's model for every site. BAO needed this so its S1 import couldn't invent local IDs.

**How to apply:** Never restore an unconditional sequence default. Don't treat a missing worker Sirius ID as corruption. Type the ID as a string in code. A site that wants automatic numbering opts in through the authority setting.
