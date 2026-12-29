# Monitor Client

**Audience:** administrators of the monitoring site. **Update when:** connection settings change.

Adds the **Sirius System Status** webclient vendor. Enable `monitor.client`, then add a connection with the
server URL (HTTPS), path (usually `/api/ws/system-status/status`), client ID and the name of the secret holding the client secret. Use
"Test connection", or run `monitor.system-status.fetch` by hand. Nothing is scheduled or saved.

A server on a private network address is refused unless `WEBCLIENT_VENDOR_ALLOWED_HOSTS` allows it for
`sirius-system-status`.

For local testing, enter `self` as the server URL to call this site's own current public address
(`PUBLIC_URL`). The site must also run `monitor.server`. In a Replit workspace that address is private, so set
this in **development only**:

    WEBCLIENT_VENDOR_ALLOWED_HOSTS={"sirius-system-status":{"allowedHosts":["*.replit.dev"],"allowPrivateAddresses":true}}

## Sites

`/monitor/sites` lists the sites to monitor; `/monitor/site/:id` shows one (Details, Edit, Logs). A site's
connections are saved monitoring connections (webclient vendors). `monitor_sites.data` is reserved for code.

Permissions `monitor.site.list`, `.view` and `.manage` each have a policy of the same name, satisfied by
`admin` or that permission. They do not include each other, except that `manage` can read the record it edits.

## Menu

The component offers a **Monitor** main menu (Home, Sites, Users, Configuration). Choose it under
Site Information → Main menu. It does not change the menu on its own.
