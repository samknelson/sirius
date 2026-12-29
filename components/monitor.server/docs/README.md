# Monitor Server

**Audience:** administrators of a site being monitored. **Update when:** the service or its reply changes.

Adds the **Sirius System Status** web service: `GET /api/ws/<configuration or alias>/status`.

To set up: enable `monitor.server`, create a web service configuration for it, then create a web service
client with a credential and give it access. The caller sends `x-ws-client-id` and `x-ws-client-secret`.

The reply has `generatedAt`, `worstPriority` and `entries` (one per status check, with its messages).
Checks older than 5 minutes are run again first. Detail drill-downs are not sent, and checks belonging to
disabled components are left out.
