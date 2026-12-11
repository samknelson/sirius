# FC (AWS) Migration Environment — Setup & Re-run Guide

How the S1→S2 migration runs in the Flight Control AWS account, and how to
reproduce the production launch path. The migration procedure itself lives in
`scripts/s1-migration/RUNBOOK.md` — this document is only the AWS plumbing
around it.

For BAO-STG web-service Template Assets configuration and required external
evidence, see [the Template Assets rollout checklist](../template-assets-bao-stg-rollout.md).
That rollout remains awaiting authorized staging verification; migration-runner
settings alone do not configure the running web service.

All identifiers below are placeholders — fill them from your private values
worksheet (see "Values to save" at the end). Never commit real endpoints,
account IDs, or connection strings to this file.

## Architecture

- **Runner VPC:** production VPC `vpc-08bed2ce763bc0b15`. Migration one-offs
  use the two production public task subnets and the dedicated migration
  security group, with `assignPublicIp=ENABLED`. This is the proven launch
  configuration; the subnets route through the VPC Internet Gateway and have
  no NAT gateway.
- **S1 source:** RDS MariaDB reached from the production VPC through the
  production-to-S1 VPC peering route. The restored/frozen source and its
  security group admit port 3306 from the migration task security group.
  Read-only MySQL user `s1ro`.
- **S2 target:** the public-disabled Neon Postgres project reached through its
  PrivateLink endpoint and private DNS. `EXTERNAL_DATABASE_URL` is unchanged;
  private DNS resolves its existing hostname to private endpoint addresses.
  Pooler URLs remain acceptable because the application resolves the direct
  endpoint as before.
- **Runner:** a dedicated `migration` Docker build target of the repo's
  Dockerfile (full source + tsx, no server), pushed to ECR, executed as ECS
  Fargate one-off tasks (`run-task`) — one task per runbook step.
- **Operator console:** use an AWS console/CloudShell session for ECR, ECS,
  Secrets Manager, and CloudWatch commands. Database connectivity is proved by
  an ECS task launched with the exact production task definition and network
  configuration, never by the operator console.

### Production task-start dependencies

Tasks need control-plane access before the container starts. The approved
public-subnet/public-IP launch provides that path for:

- ECR API and ECR Docker registry (plus the S3 gateway path used for image
  layers);
- Secrets Manager, for both database URL injections;
- CloudWatch Logs, for `awslogs`.

DNS resolution and network ACLs must also permit the S1 peering route and the
Neon PrivateLink endpoint. Missing startup connectivity usually appears as
`ResourceInitializationError`; missing database routes appear only after the
container starts. Infrastructure owners fix those paths. Do not change
connection strings or enable public Neon access as a bypass.

## One-time setup (persists in the AWS account)

These survive between sessions — you do NOT redo them for the real migration
unless noted.

### 1. ECR repo + migration image

Operator console. Rebuild/push only when the code changes (always rebuild from
the final frozen commit before the real migration):

```bash
cd /tmp
git clone -b bao-dev https://github.com/samknelson/sirius.git   # classic GitHub PAT, repo scope, short expiry; fine-grained tokens don't work for this repo
cd sirius
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
aws ecr create-repository --repository-name sirius-migration --region us-west-2   # once
aws ecr get-login-password --region us-west-2 | docker login --username AWS --password-stdin $ACCOUNT_ID.dkr.ecr.us-west-2.amazonaws.com
docker build -f docker/Dockerfile.bao-migration --target migration -t $ACCOUNT_ID.dkr.ecr.us-west-2.amazonaws.com/sirius-migration:latest .
docker push $ACCOUNT_ID.dkr.ecr.us-west-2.amazonaws.com/sirius-migration:latest
```

If the build hits "no space left on device": `docker system prune -af`.
Delete the GitHub token afterward.

### 2. Secrets Manager

Operator console. Two secrets; update with `put-secret-value` when values
change (new tasks pick up the latest automatically):

```bash
aws secretsmanager create-secret --region us-west-2 \
  --name sirius-migration/EXTERNAL_DATABASE_URL --secret-string '<neon url>'
aws secretsmanager create-secret --region us-west-2 \
  --name sirius-migration/S1_DATABASE_URL \
  --secret-string 'mysql://s1ro:<pw>@<rds-endpoint>:3306/smf_prod'
```

Gotchas: single-quote the strings; no trailing whitespace/newline inside the
value (verify with `get-secret-value ... --output text | cat -A` — the line
must end in a bare `$`); keep the s1ro password free of `@ : / #` so the URL
needs no encoding.

### 3. CloudWatch log group

The FC execution role cannot create log groups — create it once yourself:

```bash
aws logs create-log-group --log-group-name /sirius-migration --region us-west-2
```

### 4. Task definition `sirius-migration`

Fargate, 1 vCPU / 2 GB, `awsvpc`, reusing the FC web service's
`executionRoleArn`. Container `migration`, image = the ECR image, `secrets`
mapping the two Secrets Manager ARNs to `EXTERNAL_DATABASE_URL` /
`S1_DATABASE_URL`, awslogs driver → group `/sirius-migration`.

Time zone: the image bakes in `TZ=America/Los_Angeles` (RUNBOOK §1 "Time
zone pin"); put nothing about `TZ` in the task definition or in run-task
overrides. The **web service's** task definition must carry
`TZ=America/Los_Angeles` too before any parity read or cutover — the
migration gate checks the database and its own process, but it cannot see
the web task's environment. The web services are deployed by Flight Control,
so the variable is set there (project → environment → web service →
*Environment Variables* → `TZ=America/Los_Angeles`, then deploy); there is no
GitHub-side variable for this. Evidence is the web service's CloudWatch boot
line `System time zone: America/Los_Angeles (from TZ in the environment)`
or the in-app environment screen's `TZ` row with source "environment" —
RUNBOOK §12 step 0 has the per-environment checklist.

```bash
aws ecs register-task-definition --cli-input-json file://migration-taskdef.json --region us-west-2
```

Keep `migration-taskdef.json` in your values worksheet. Registration is
per-revision; re-register only if it changes.

## Per-migration setup

### 5. Fresh S1 snapshot → RDS copy

For the real migration this MUST be a snapshot taken at the freeze:

1. Snapshot the live S1 RDS instance.
2. Restore it into the S1-side VPC/subnets already routed to production VPC
   `vpc-08bed2ce763bc0b15` by the production peering connection. Use a DB
   security group that allows 3306 from the production migration task path.
   (Snapshot restores default to the
   VPC default SG — pass `--vpc-security-group-ids` explicitly or fix with
   `modify-db-instance` after.)
3. Master password carries over from the source; reset via
   `modify-db-instance --master-user-password` if unknown.

### 6. Read-only user

```bash
sudo yum install -y mariadb105
mysql -h <rds-endpoint> -u <master-user> -p
```
```sql
SHOW DATABASES;   -- confirm smf_prod
CREATE USER 's1ro'@'%' IDENTIFIED BY '<alphanumeric password>';
GRANT SELECT, SHOW VIEW ON smf_prod.* TO 's1ro'@'%';
```

Test: `mysql -h <rds-endpoint> -u s1ro -p -e "SELECT COUNT(*) FROM smf_prod.node;"`
(prod shows ~9.2M). Then update the `sirius-migration/S1_DATABASE_URL` secret
from the operator console.

### 7. Choose the target traffic mode

For the initial operator-paced bootstrap/manual loader chain, stop app traffic
because the standalone loader commands do not take the app-write fence:

```bash
aws ecs update-service --region us-west-2 --cluster <cluster> \
  --service <fc-web-service> --desired-count 0
```

Scale back to 1 whenever you want to check the migration dashboard
(`/config/s1-migration`, component `sitespecific.bao.s1migration`), back to 0
before the next standalone loader. Leave it up after parity gates pass.

For one-command wet daily or final-freeze runs (`sync.ts`), keep desired count
at **1**. The sync waits for in-flight writes, keeps reads online, returns
retryable 503s for new mutations, and defers cron/WMB work until it releases
the fence automatically.

## Running steps and proving the private launch path

Every runbook step is the same command with a different override — run from
the operator console, sequentially, and wait for exit 0 before the next:

```bash
aws ecs run-task --region us-west-2 \
  --cluster <cluster> \
  --launch-type FARGATE \
  --task-definition sirius-migration \
  --network-configuration 'awsvpcConfiguration={subnets=[<production public task subnets>],securityGroups=[<production migration SGs>],assignPublicIp=ENABLED}' \
  --overrides '{"containerOverrides":[{"name":"migration","command":["npx","tsx","scripts/s1-migration/<step>"]}]}'
```

Use the approved production migration subnet and security-group values from
the private worksheet. They must be in `vpc-08bed2ce763bc0b15`; do not copy a
rehearsal service configuration or rely on the removed migration-stage peering.

Before Phase 1, run this exact command with `<step>` set to
`preflight-private-connectivity.ts`. It uses the unchanged
`S1_DATABASE_URL` and `EXTERNAL_DATABASE_URL`, performs no writes, requires
both names to resolve exclusively to private addresses, opens a read-only
session/transaction to each database, and prints only aggregate evidence.
Save the CloudWatch lines from `dns:` through `PASS`, plus task definition
revision, image digest, subnet IDs, security-group IDs, task ARN, timestamp,
and exit code. Do not save hostnames, IP addresses, URLs, credentials, database
names, or source rows.

If the task does not start, DNS is not private, or either connection fails,
record FAIL and stop. Hand the evidence to the AWS/Neon infrastructure owners;
do not alter loader code, hostnames, public-access settings, or URL formats.

Sanitized evidence record:

```text
timestamp=<UTC timestamp>
taskArn=<ARN> taskDefinitionRevision=<revision> imageDigest=<digest>
vpc=vpc-08bed2ce763bc0b15 subnets=<IDs> securityGroups=<IDs> publicIp=DISABLED
[private-connectivity] S1 dns: addresses=<count> families=<families> allPrivate=true
[private-connectivity] S2 dns: addresses=<count> families=<families> allPrivate=true
[private-connectivity] S1 database: reachable readOnlySession=true
[private-connectivity] S2 database: reachable readOnlyTransaction=true
[private-connectivity] PASS
exitCode=0
```

Monitoring:

```bash
aws logs tail /sirius-migration --region us-west-2 --follow
aws ecs list-tasks --region us-west-2 --cluster <cluster>                      # running
aws ecs list-tasks --region us-west-2 --cluster <cluster> --desired-status STOPPED
aws ecs describe-tasks --region us-west-2 --cluster <cluster> --tasks <arn> \
  --query 'tasks[0].[stoppedReason,containers[0].exitCode]'
```

Tasks keep running when CloudShell times out. Long poles (stage, hours,
benefit-history) can run for hours — normal.

Step sequence and flags: follow `scripts/s1-migration/RUNBOOK.md` §3–§5
exactly (bootstrap-target [--wipe if target has data] → stage.ts →
seed-trust-config.ts → loaders in order → parity gates). No
`--allow-rejects` on first runs; `--migration-mode` is mandatory on
hours/log-notes/packet-tags.

## Values to save (private worksheet — NOT in the repo)

- AWS account ID, region (us-west-2), FC ECS cluster name, FC web service name
- Production migration network config (both public task subnets, dedicated
  migration security group, `assignPublicIp=ENABLED`)
- FC execution role ARN
- `migration-taskdef.json` (full file)
- RDS copy: instance identifier, endpoint, master username/password,
  DB name (`smf_prod`), DB security group id, subnet group name
- s1ro password
- Snapshot identifier used
- Neon target URL (also in Secrets Manager)
- The two Secrets Manager secret names/ARNs
- GitHub: none (tokens are disposable — make a fresh short-lived one per clone)

Everything except the RDS copy and its passwords persists in AWS between
sessions; the worksheet is mainly so you can rebuild after a teardown.

## Production lifecycle

1. **Phase 1 — frozen initial load.** Rebuild from the approved immutable
   commit, restore the agreed S1 snapshot, recreate `s1ro`, repoint the S1
   secret to that restore, and repoint the external target secret to production
   Neon. Run the private-connectivity preflight. With app traffic stopped,
   bootstrap and run exactly one full frozen loader chain. Validate against the
   frozen S1 restore and the recorded rehearsal baseline. Keep the restore
   until Phase 1 evidence is accepted; then retire it under the infrastructure
   retention procedure.
2. **Phase 2 — daily sync.** Repoint `S1_DATABASE_URL` to the approved live
   read-only S1 endpoint before the first daily run and re-run the connectivity
   preflight. Keep `EXTERNAL_DATABASE_URL` on production Neon. Run
   `sync.ts --mode daily` manually with the app at desired count 1. See RUNBOOK
   §12 for identity scans, verified fingerprints, retries, and findings.
3. **Phase 3 — final freeze and cutover.** Freeze S1 writes, run
   `sync.ts --mode final-freeze`, require every final gate to pass, then follow
   the unchanged manual Okta/canary/cutover sequence in RUNBOOK §4.15–§4.17.

## Automated Phase 2 daily sync

Automation is deliberately an AWS control-plane concern, not an app cron.
EventBridge Scheduler starts the existing migration task in the same private
network. The database advisory lock remains the overlap authority. A failed
container is not retried automatically; an operator reviews it and launches a
manual rerun only after confirming that the earlier task is stopped.

### One-time prerequisites

1. Repoint the existing `sirius-migration/S1_DATABASE_URL` secret to the
   approved read-only live `smf-db-prod` URL. Do not change
   `EXTERNAL_DATABASE_URL`.
2. Register an immutable migration task revision whose image is pinned as
   `repository@sha256:...` (a tag, including a commit tag, is not sufficient)
   containing
   this code. Keep the same image, two secret mappings, execution role, public
   task subnets, dedicated migration security group, and
   `assignPublicIp=ENABLED` for preflight, manual proof, and scheduled launches.
3. Give the task role only `sns:Publish` to the migration alert topic. Give the
   Scheduler role only `ecs:RunTask` on the pinned task revision and
   `iam:PassRole` for its task/execution roles, plus `sqs:SendMessage` to the
   Scheduler DLQ. Keep the web service desired count at **1**.
4. Create an SNS topic and confirmed email subscriptions for the operations
   distribution list. Set its ARN only in the task override as
   `S1_SYNC_ALERT_TOPIC_ARN`; it is not secret.
5. The helper configures EventBridge Scheduler
   `TargetErrorCount`/`InvocationDroppedCount` alarms for its schedule group
   and an EventBridge rule for nonzero ECS `STOPPED` events. Both target the
   SNS topic with aggregate-only messages. This is distinct from container
   self-reporting: a launch failure means no container existed to publish its
   own result. Do not replace the input transformer with full task logs,
   container environment, or source events.

The checked-in helper validates and creates both schedules initially disabled:

```bash
chmod +x scripts/s1-migration/aws/configure-daily-sync.sh
# Fill the non-secret identifiers from the private worksheet:
export AWS_REGION=us-west-2
export ECS_CLUSTER_ARN='<production cluster ARN>'
export MIGRATION_TASK_DEFINITION='<immutable task definition ARN:revision>'
export MIGRATION_CONTAINER_NAME=migration
export PRIVATE_SUBNET_IDS='<subnet-a>,<subnet-b>'
export SECURITY_GROUP_IDS='<sg-id>'
export SCHEDULER_ROLE_ARN='<scheduler role ARN>'
export S1_SYNC_ALERT_TOPIC_ARN='<SNS topic ARN>'
export SCHEDULER_DLQ_ARN='<SQS dead-letter queue ARN>'
scripts/s1-migration/aws/configure-daily-sync.sh validate
scripts/s1-migration/aws/configure-daily-sync.sh apply
```

`apply` creates/updates two **disabled**, exact-time weekday schedules:

- `cron(1 0 ? * MON-FRI *)`, `America/Los_Angeles`: one Fargate task at
  00:01 Pacific, Monday through Friday, running
  `npx tsx scripts/s1-migration/run-scheduled-daily.ts`. The no-argument
  wrapper always launches production daily sync with `--skip-seeders` and
  rejects a result report unless `skipSeeders: true`.
- `cron(0 9 ? * MON-FRI *)`, `America/Los_Angeles`: one Fargate task at
  09:00 Pacific, Monday through Friday, running
  `npx tsx scripts/s1-migration/check-scheduled-daily-late.ts`.

The named timezone, not a UTC offset, handles daylight-saving transitions.
Both targets use task count 1, the proven public-IP launch configuration, zero
Scheduler retries, and the same SQS dead-letter queue. Alarm on that queue's
visible-message count and retain its messages until an operator has reviewed
each launch failure.

### Required enable gate

Do not enable either schedule until all of this evidence is retained:

1. Run `preflight-private-connectivity.ts` with the pinned task revision and
   exact production network. Keep the sanitized evidence block from “dns” to
   `PASS`; confirm separately in the private worksheet that the approved live
   source identity is `smf-db-prod`.
2. Run the helper’s printed manual-proof command. It uses the same task
   revision, network, wrapper, and alert topic as the schedule. Require ECS
   exit 0, aggregate `result=PASS`, all gate statuses passing, write-fence
   release, and receipt of the sanitized completion message.
3. Inspect `s1_staging.runs` or the migration dashboard for that aggregate run.
   The report contains duration, gate statuses, fleet totals, and findings by
   kind. Do not copy source rows or credentials into evidence.
4. Exercise the disabled schedule with a temporary controlled expression or
   the exact printed `run-task` command. Confirm exactly one task, pinned
   revision/image, private network, expected secrets, and no operator flags.
5. Prove alerts without changing normal production data:
   - launch failure: temporarily target a deliberately invalid test-only task
     revision or deny the test Scheduler role, then confirm the Scheduler
     failure alarm/DLQ notification;
   - nonzero exit: launch the migration image with a test override that exits
     nonzero, then confirm the ECS STOPPED rule notification;
   - findings: publish a synthetic aggregate-only test message to the SNS topic
     (do not manufacture production findings);
   - late check: launch `check-scheduled-daily-late.ts` against a transactionally
     isolated test target/date, or publish its documented synthetic test
     message. Never delete or alter production run history to force lateness.
6. Restore the exact targets and run `configure-daily-sync.sh validate`, then
   `configure-daily-sync.sh enable`.

### Daily inspection and manual recovery

CloudWatch `/sirius-migration` is the progress stream. The durable source of
truth is the newest `s1_staging.runs` row whose args identify ordinary
production daily sync. Notifications distinguish:

- completion success;
- completion with aggregate findings by kind (triage required even though the
  daily gate passed);
- wrapper/sync failure;
- ECS nonzero exit;
- Scheduler target/launch failure;
- no ordinary successful completion by 09:00 Pacific.

Before a manual rerun, use `ecs describe-tasks` and confirm the prior task has
`lastStatus=STOPPED`. Review its aggregate report and CloudWatch stream. Rerun
the ordinary wrapper with the same task/network configuration. Do not add
`--skip-stage`, `--force-reconcile`, or allowances to scheduled recovery. If an
exceptional operator repair needs such a flag, run `sync.ts` directly under
the existing runbook approval process; it is not a scheduler rerun.

Ordinary scheduled daily runs intentionally skip `seed-trust-config` and
`seed-policy-benefits`. EC and UH exclude four inactive historical benefits;
rerunning the seeders would fail their ownership checks or restore assignments
that operations deliberately removed. The aggregate fleet report must show
both seeder steps as skipped while all remaining fleet and parity gates run.
This is only the automated Phase 2 policy. Phase 3 final-freeze remains the
separate approved `sync.ts --mode final-freeze` procedure, which refuses
`--skip-seeders` and runs both seeders.

While a wet sync holds the write fence, reads remain available and application
mutations receive retryable 503 responses. The web service stays at desired
count 1.

### Disable before Phase 3

Before S1 is frozen:

```bash
scripts/s1-migration/aws/configure-daily-sync.sh disable
```

Then verify both schedules report `DISABLED`. Disabling prevents future
launches but does **not** stop a task already running. Inspect ECS explicitly:
allow a healthy run to finish, or use `stop-task` only as a recorded operator
decision after assessing the partial run. Confirm it is `STOPPED` and the
write fence has released before starting the Phase 3 final-freeze command.
