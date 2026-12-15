# Debug

## Web-service request/response capture

Capture is **off by default**, even when Debug is enabled. Enable the singleton
Oneoff plugin configuration **Oneoff Log Full Webservice Requests** to capture
requests reaching `/api/ws` in private
System Logs entries under module `webservice_debug`, including authentication
and dispatch failures. Entries contain parsed request bodies and query values,
headers, full response text, HTTP status, timing and completion state. There is
no payload truncation; credential fields and echoes of request credentials are
masked. Response text is captured before HTTP compression, not as wire bytes.
An interrupted response is marked incomplete and contains only captured bytes.

Enable Debug on the process serving web-service traffic, briefly enable the
oneoff configuration, reproduce the problem, inspect the log details, then disable
the configuration. Other Debug tools can stay enabled. The configuration's
Enabled switch is the capture switch; **Check capture status** is informational,
not a background start/stop action. Normal cross-process configuration refresh
applies; an already captured exchange may finish after disabling.
Captures can contain worker
personal data, and large/streaming responses increase memory and log storage.
System Logs requires admin access. These entries are not linked to entity/client
history and do not publish shared LOG events. Existing captures remain after
Debug is disabled; normal explicit log-retention policies can remove them.
Requests refused by the service-role gate, body parser or upstream proxy before
the web-service dispatcher are outside this capture.

This normal manifest-discovered component retains ID `debug`, the `debug`
record-viewer permission, its default-off flag and existing diagnostic URLs.
It has no schema and source removal never deletes flags, role assignments,
logs or cleanup settings. Stop, remove this directory, discover, rebuild and
restart to omit the feature; hot source removal is not supported.

## Access and behavior

- Quick-masquerade toolbar shortcut in the top header (`header.actions` slot)
  requires enabled Debug and either `masquerade` or `admin` permission (or an
  active masquerade session). Core masquerade endpoints, the Users menu page,
  and the active-masquerade header banner remain host-owned regardless of Debug.
- Catalog viewers (`/config/catalogs` and `/config/catalogs/:catalogId`)
  require enabled Debug and admin access. Their pages, routes and navigation
  are owned here. The shared catalog framework and `/api/catalogs` endpoints
  remain host-owned: ordinary configuration and Template Studio consume them
  independently of Debug.
- Event Bus (`/admin/debug/event-bus` and `/api/admin/debug/event-bus/*`)
  requires enabled Debug and admin access.
- Worker/employer/company JSON actions require enabled Debug and permission
  `debug`, in addition to the host record's normal access.
- `/api/dispatch-jobs/:id/eligible-workers-sql` requires enabled Dispatch,
  enabled Debug and admin access. SQL compilation uses the normal eligibility
  query builder. The route and compiler belong to Dispatch, not Debug; removing
  Dispatch's source does not load them through Debug startup. Ordinary worker
  listing and plugin construction stay in Dispatch.
- ECHP's date input is admin-only. Both eligibility and purchase send the input
  in their query and the query identity changes with it. Disabled/unmounted
  contributions no longer supply inputs. The server independently resolves the
  effective (possibly masqueraded) user and requires admin permission.
  Absent/disabled Debug uses the process-local current date.
- Private SAML observations capture success, access denial and SAML errors as
  `saml_debug`, with full assertions and mapping explanations. Failures are
  best-effort and cannot change authentication or role assignment. No raw
  observations go onto the event bus or into catalog entries. These captures
  use the log transport's private-entry option, bypassing normal LOG event
  publication while retaining the complete stored entry.

## Sensitive logging and retention

Full payload capture is intentional, not redacted. Restrict System Logs access.
Captures are not bound to entity/host log histories, which may have wider
audiences. Ordinary authentication failure logs independently include full SAML
responses; removal of Debug does **not** remove those normal auth logs.

While enabled, Debug suggests a **disabled** seven-day `saml_debug` cleanup
policy. Administrators must opt in to both the policy and the separate Log
Cleanup cron. Absent/disabled Debug no longer supplies this suggestion. Explicit
stored policies still clean historical captures without Debug installed. No
retention duration or saved setting is rewritten.

The shared event-bus history, storm protection and notifier/template-preview
consumers remain host-owned.
