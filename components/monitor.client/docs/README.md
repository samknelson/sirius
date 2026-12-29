# Monitor Client

**Audience:** administrators of the monitoring site. **Update when:** connection settings change.

Adds the **Sirius System Status** webclient vendor. Enable `monitor.client`, then add a connection with the
server URL (HTTPS), path, client ID and the name of the secret holding the client secret. Use
"Test connection", or run `monitor.system-status.fetch` by hand. Nothing is scheduled or saved.

A server on a private network address is refused unless `WEBCLIENT_VENDOR_ALLOWED_HOSTS` allows it for
`sirius-system-status`.
