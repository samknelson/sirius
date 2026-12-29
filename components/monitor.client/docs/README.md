# Monitor Client

**Audience:** administrators of the monitoring site. **Update when:** connection settings change.

Adds the **Monitor Sirius System Status** webclient vendor. Enable `monitor.client`, then add a connection with the
server URL (HTTPS), path (usually `/api/ws/system-status/status`), client ID and the name of the secret holding the client secret. Use
"Test connection", or run `monitor.system-status.fetch` by hand. Nothing is scheduled or saved.

A server on a private network address is refused unless `WEBCLIENT_VENDOR_ALLOWED_HOSTS` allows it for
`monitor-sirius-system-status`.

For local testing, enter `self` as the server URL to call this site's own current public address
(`PUBLIC_URL`). The site must also run `monitor.server`. In a Replit workspace that address is private, so set
this in **development only**:

    WEBCLIENT_VENDOR_ALLOWED_HOSTS={"monitor-sirius-system-status":{"allowedHosts":["*.replit.dev"],"allowPrivateAddresses":true}}

## Sites

`/monitor/sites` lists the sites to monitor; `/monitor/site/:id` shows one (Details, Edit, Logs). A site's
connections are saved monitoring connections (webclient vendors). `monitor_sites.data` is reserved for code.

Manage them on the site's Edit page. **Create** and the edit tool open the same form as the Plugins screen; a
connection created there is added to the site and starts enabled. The delete tool deletes the saved connection
itself. Each connection's **Test connection** button shows whether it works, or why not (`admin` only).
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
