# Monitor Client

**Audience:** administrators of the monitoring site. **Update when:** connection settings change.

Adds the **Monitor Sirius System Status** webclient vendor. Enable `monitor.client`, then add a connection with the
server URL (HTTPS), path (usually `/api/ws/system-status/status`), client ID and the name of the secret holding the client secret. Use
"Poll" (`monitor.poll`). Connections are also polled on a schedule (see Polls).

A server on a private network address is refused unless `WEBCLIENT_VENDOR_ALLOWED_HOSTS` allows it for
`monitor-sirius-system-status`.

For local testing, enter `self` as the server URL to call this site's own current public address
(`PUBLIC_URL`). The site must also run `monitor.server`. In a Replit workspace that address is private, so set
this in **development only**:

    WEBCLIENT_VENDOR_ALLOWED_HOSTS={"monitor-sirius-system-status":{"allowedHosts":["*.replit.dev"],"allowPrivateAddresses":true}}

## Monitor HTTPS

The `monitor-https` vendor requests one URL (public HTTPS, port 443, no redirects) and returns the status,
headers and body. Any HTTP status is a successful poll. Bodies over 1 MB are cut and marked; non-text bodies
are base64. Headers may include cookies.

## Monitor Freeman EDLS

The `monitor-freeman-edls` vendor gets a Microsoft Entra token, exchanges it for a Freeman token and requests one
sheet (page 0, default status) from the EDLS export. The connection names a secret holding a JSON object with
`ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_SECRET`, `ENTRA_SCOPE`, `CLIENT_ID`, `FREEMAN_MTM_URL` and
`FREEMAN_API_URL` (full https addresses). UAT and production each use their own secret.

A poll is `ok` when all three steps succeed, `warning` when the export returns no sheets and `error` otherwise.
Its data records each request and response. Only `ENTRA_SECRET` and the two tokens are redacted: the record holds
**real worker details and any cookies**, is visible to admins only, and is kept as long as other polls. A redirect
or refused address is reported without the record. "Test connection" runs all three steps too.

## Bookmarks

With the `bookmark` component on, a site's header has a bookmark button.
Bookmarks show the site's name only to people who can view sites, and link through Go.

## Quicksearch

The **Monitor Sites** search finds sites by name or Sirius ID. Create its one configuration under the
Quicksearch plugins and choose the roles. A role also needs permission to view sites.

## Monitoring connections

A webclient vendor can be attached to a site when it declares the `monitor.poll` operation. To add a new
kind of monitor, declare that operation; the site pages need no change.

## Polls

Connections that offer `monitor.poll` have an optional **Minutes between polls** setting, stored at
`data.monitor.minutesBetweenPolls` and shown on the site's Edit page. Only the scheduled **Monitor Polls** job
honours it: it skips a connection polled (by anyone) within that time, with a minute's slack. Blank means every run.
The job runs every 5 minutes by default, so shorter or uneven values round up to a run. **Poll** is not limited.
The component adds the field through the `wc-vendors.config-fields` alter hook.

"Poll" on a site's Details page (`admin` only) goes through `pollConnection(configId)`
(`server/services/poll.ts`), the one way to poll, as does the schedule. It writes a
`monitor_polls` entry as pending, runs `monitor.poll`, then records status, duration and message.
System status takes the worst level of any check (`info` is `ok`); HTTPS is `error` for a 4xx or 5xx
answer. A poll that fails is an `error` entry. `metric` is not filled by either vendor yet.

The **Monitor Polls** cron job polls every enabled connection of every enabled site, by default every five minutes
(change or switch it off under Cron Jobs). Connections whose saved connection is disabled are skipped.

The Details page shows each connection's newest entry. The site's Polls tab lists entries for its current connections.
Every entry has an eye button opening **Poll details**, the one modal for a poll, which reads it from
`/api/monitor/sites/:id/polls/:pollId` (`monitor.site.view`): an entry of one of the site's connections or one its
incidents refer to. Reply data is sent only there, and only to admins.
`timestamp` is the naive wall clock of the server's configured time zone. The **Monitor Polls** data
retention policy deletes entries after 365 days (configurable). These rows are not logged or tracked in
record history.

## Incidents

An incident's status is `warning` or `error`.

An incident is open while **Active** is on, and closed once it is off; the end date does not decide this.
**Active** means the incident is still unresolved, so an open incident may have an end date in the past.

The Details page, the Incidents tab and (for the start poll) the sites list show each incident's start and end poll,
when it has one, with its poll details. On the sites list the button needs `monitor.site.view`.

The Details page shows a site's open incidents and its five closed ones with the newest start.

The **Open Incidents** dashboard widget lists every site's open incidents for `admin`, `monitor.site.view` and
`monitor.site.manage`. Roles, order and auto-refresh are set in the dashboard configuration.

The **Incidents** column on `/monitor/sites` shows each site's open incidents (status and how long ago each
started), newest start first, or "—".
Anyone who can list sites sees it. It updates when the list is opened again, not while it is on screen.

A site's Incidents tab lists its incidents, newest start first; `monitor.site.manage` can add, edit and delete them
by hand. Start and end are the server's wall clock, like poll times; the end date is optional, and setting it by hand does not switch
**Active** off. The form does not offer the start and end poll; those are for code to set. Deleting a connection or poll keeps the incident and clears
the reference. Incidents keep record history but write no audit log entries.

Every poll, scheduled or by hand, updates them. A `warning` or `error` poll of an enabled connection on an
enabled site opens an incident, unless that connection already has an active one. A worse later poll raises the
incident's status and message; an `ok` or `notice` poll ends it and clears **Active**. Polls never change or close incidents
entered by hand, though an active one naming the connection stops another from being opened. If someone closes a
poll's incident while the problem continues, the next poll opens a new one. Disabling or deleting a connection or
disabling its site leaves an open incident open. A request this site itself refused to make (rate limit or
maintenance) does not change incidents.

## Subscriptions

A site's Subscriptions tab (`monitor.site.manage` only) subscribes existing contacts, one subscription per contact and
site: media (`sms`, `email`, `inapp`; at least one), incident threshold (warning, error), heartbeat frequency
(daily, weekly, monthly, never) and enabled. A new one is enabled; its contact cannot be changed. The contact search
returns up to 20 matches with name and email. Deleting the contact or the site
deletes the subscription. Subscriptions keep record history but write no audit log entries.

## Alerts and heartbeats

Three event notifiers send to subscribers: **Monitor incident opened**, **Monitor incident closed** and **Monitor
heartbeat**. Nothing is sent until an admin creates an enabled configuration of each one wanted and picks its media.
A message goes on a medium only when the subscription and the configuration both select it. Disabled sites and
disabled subscriptions get nothing. In-app needs a user account
with the contact's email, and SMS an active phone number; otherwise that medium is skipped. The per-person
notification limit applies.

The wording is fixed in code (`server/plugins/event-notifier/messages.ts`) and cannot be edited; templates saved on a
configuration earlier are ignored. Times are the server's wall clock, labelled with its time zone.

* **Email** carries the site, the incident (status, worst status, times, message), its connection (name, type, address
  or path), the opening and, once closed, closing poll, and links. A heartbeat adds every open incident in the same
  detail and each connection's latest poll. User names, passwords and query strings are left out of connection addresses.
* **SMS** is a short summary with the incident message and a link. **In-app** is a shorter one. Neither has poll JSON;
  long text is cut, and a heartbeat with many open incidents counts those it cannot list.

**Every email subscriber receives the complete poll JSON**, which can contain response headers, cookies and bodies.
This is deliberate and differs from the app, where only admins see poll JSON: subscribe only contacts who may see it.
An email that would exceed about 10 MB leaves out the remaining JSON blocks and links to the site instead.

* **Opened.** Sent when an incident is saved (by hand or by a poll) with **Active** on and a status at or above the
  subscriber's threshold (warning < error): once per incident, subscriber and medium. If the status worsens,
  those who newly qualify are told then. The end date plays no part.
* **Closed.** Sent when a save switches **Active** off, to subscribers whose threshold the incident had met at its
  worst: once per incident, subscriber and medium, even if it is reopened and closed again. Deleting an incident, or
  creating one already inactive, sends nothing.
* **Heartbeat.** Follows the daily tick (about midnight, server time): daily subscriptions every day, weekly on
  Mondays, monthly on the 1st. One message per site, with its status (the worst of its Active incidents, else `ok`)
  and those incidents. A repeated tick sends nothing more; a day missed while the server was down is not made up.
  The tick comes from the **Cron Tick Emitter** job, so heartbeats stop if it is switched off.

A message whose send fails after it was recorded is not retried. Incidents saved while the component is disabled
send nothing.

## Site record history

Adding, editing or deleting a subscription (including through contact deletion) or a connection (including editing or
deleting the saved connection on the Plugins screen) updates the site's sub-record stamp. Core offers the
`plugin-config.change-effects` and `record.deletion-effects` alter hooks for the changes made outside this component.

## Sites

`/monitor/sites` lists the sites to monitor; `/monitor/site/:id` shows one (Details, Edit, Polls, Incidents, Subscriptions, Logs). A site's
connections are saved monitoring connections (webclient vendors). `monitor_sites.data` is reserved for code.

Manage them on the site's Edit page. **Create** and the edit tool open the same form as the Plugins screen; a
connection created there is added to the site and starts enabled. The delete tool deletes the saved connection
itself. On the Details page, each connection's **Poll** button checks it now (`admin` only).
A connection belongs to at most one site, so **Add an existing connection** lists only unused ones.
Deleting a site also deletes its saved connections.

Creating, editing and deleting connections (including by deleting a site that has any) requires `admin`.
`monitor.site.manage` is enough to add an unused connection, switch one on or off for a site, and delete a
site with none.

Permissions `monitor.site.list`, `.view` and `.manage` each have a policy of the same name, satisfied by
`admin` or that permission. They do not include each other, except that `manage` can read the record it edits.

## Menu

The component offers a **Monitor** main menu (Home, Sites, Users, Configuration). Choose it under
Site Information → Main menu. It does not change the menu on its own.
