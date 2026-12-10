# Check the Freeman UAT assignment export

**Audience:** administrators and engineers investigating the Freeman UAT
web-service integration. **Update when:** authentication, gateway routing,
secret names or the export contract changes.

This is a read-only export check. Authentication can update ordinary usage
records and request logs. Do not change configuration, create test workers or
dump real worker records to troubleshoot this connection.

## Required secrets

Supply these through the workspace Secrets tool or your approved environment
secret manager. Never paste their values or generated tokens into this document,
scripts, commands, logs or Git:

- `FREEMAN_UAT_ENTRA_TENANT_ID`
- `FREEMAN_UAT_ENTRA_CLIENT_ID`
- `FREEMAN_UAT_ENTRA_SECRET`
- `FREEMAN_UAT_ENTRA_SCOPE`
- `FREEMAN_UAT_CLIENT_ID`

The last variable is the **Sirius-issued public client key for UAT**. It is not
the Entra application ID, the JWT's `client_id` claim or a database record ID.
The Sirius client must use the configured Freeman bearer authentication
provider and have the service grant needed for the export.

## The three requests

1. **Obtain an Entra token.**
   POST to
   `https://login.microsoftonline.com/{tenant_id}/oauth2/v2.0/token`
   with `Content-Type: application/x-www-form-urlencoded`:

   | Form field | Value |
   | --- | --- |
   | `grant_type` | `client_credentials` |
   | `client_id` | `FREEMAN_UAT_ENTRA_CLIENT_ID` |
   | `client_secret` | `FREEMAN_UAT_ENTRA_SECRET` |
   | `scope` | `FREEMAN_UAT_ENTRA_SCOPE` |

   Read the token from the JSON field **`access_token`**.

2. **Exchange it for a Freeman bearer token.**
   POST JSON to **`https://dev.api.freeman.com/authorization/m2m/token`**:

   ```json
   { "entraToken": "<fresh Entra access_token>" }
   ```

   The **`dev.api` hostname is intentional for this UAT flow**, as instructed
   by the owner and verified against the live endpoints. Do not substitute
   `uat.api` based on the name alone.

   Read the exchanged token from **`accessToken`** (camelCase), not
   `access_token`. The response also supplies `expiresIn` and `tokenType`.

3. **Request a small UAT export page.**
   POST to
   **`https://uat.api.freeman.com/people/resource-assignment/v1/assignments`**
   with:

   - `Content-Type: application/json`
   - `X-WS-Client-ID`: value of `FREEMAN_UAT_CLIENT_ID`
   - `Authorization: Bearer <fresh Freeman accessToken>`

   Do not put literal quote characters around the token in the header.
   This gateway address reaches the Sirius web-service handler; keep the
   owner-supplied address rather than guessing a `/api/ws` URL.

   Send the legacy **array of four strings**, with the filter itself encoded
   as a JSON string:

   ```json
   ["v1_sheet_export", "", "", "{\"page\":\"0\",\"limit\":\"1\"}"]
   ```

   The service defaults to scheduled sheets (`status: "lock"`). Supported
   filter values such as `page`, `limit`, `status` and `start_date` are
   strings. Page is zero-based. An empty POST body is **not** accepted:
   it returned HTTP 400 with `code: "INVALID_BODY"` during verification.

## Repeatable check without exposing tokens or worker details

Run this from an environment with the five secrets supplied above and Node.js
24 available. It uses built-in Node APIs only, verifies HTTPS normally,
refuses redirects, keeps both tokens in process memory, and prints only HTTP
statuses, counts and field types. It does not save the raw response.

```sh
node <<'NODE'
(async () => {
  const names = [
    "FREEMAN_UAT_ENTRA_TENANT_ID", "FREEMAN_UAT_ENTRA_CLIENT_ID",
    "FREEMAN_UAT_ENTRA_SECRET", "FREEMAN_UAT_ENTRA_SCOPE",
    "FREEMAN_UAT_CLIENT_ID",
  ];
  const env = process.env;
  const missing = names.filter(name => !env[name]);
  if (missing.length) throw new Error("Missing secret names: " + missing.join(", "));

  async function post(stage, url, headers, body) {
    let response;
    try {
      response = await fetch(url, {
        method: "POST", headers, body, redirect: "error",
        signal: AbortSignal.timeout(60000),
      });
    } catch {
      throw new Error(stage + ": network, redirect or timeout failure");
    }
    console.log(stage + ": HTTP " + response.status);
    if (!response.ok) throw new Error(stage + ": request refused; inspect private server diagnostics");
    try { return await response.json(); }
    catch { throw new Error(stage + ": response was not JSON"); }
  }
  const entra = await post("Entra",
    "https://login.microsoftonline.com/" +
      encodeURIComponent(env.FREEMAN_UAT_ENTRA_TENANT_ID) + "/oauth2/v2.0/token",
    { "Content-Type": "application/x-www-form-urlencoded" },
    new URLSearchParams({
      grant_type: "client_credentials",
      client_id: env.FREEMAN_UAT_ENTRA_CLIENT_ID,
      client_secret: env.FREEMAN_UAT_ENTRA_SECRET,
      scope: env.FREEMAN_UAT_ENTRA_SCOPE,
    }));
  if (typeof entra.access_token !== "string" || !entra.access_token.trim())
    throw new Error("Entra: missing access_token");

  const freeman = await post("Freeman exchange",
    "https://dev.api.freeman.com/authorization/m2m/token",
    { "Content-Type": "application/json" },
    JSON.stringify({ entraToken: entra.access_token }));
  if (typeof freeman.accessToken !== "string" || !freeman.accessToken.trim())
    throw new Error("Freeman exchange: missing accessToken");

  const result = await post("UAT assignments",
    "https://uat.api.freeman.com/people/resource-assignment/v1/assignments",
    {
      "Content-Type": "application/json",
      "X-WS-Client-ID": env.FREEMAN_UAT_CLIENT_ID,
      Authorization: "Bearer " + freeman.accessToken.trim(),
    },
    JSON.stringify(["v1_sheet_export", "", "", JSON.stringify({ page: "0", limit: "1" })]));

  const payload = result?.data?.data;
  if (result?.success !== true || result?.data?.success !== true ||
      !Array.isArray(payload?.sheets) || !/^\d+$/.test(payload?.paging?.total_records) ||
      typeof payload.paging.total_records !== "string" ||
      !["page", "limit", "offset"].every(key => Number.isInteger(payload.paging[key])))
    throw new Error("UAT assignments: unexpected export envelope or paging types");
  if (!payload.sheets.every(sheet => Array.isArray(sheet.crews) &&
      sheet.crews.every(crew => Array.isArray(crew.assignments))))
    throw new Error("UAT assignments: invalid crew or assignment arrays");

  const crews = payload.sheets.flatMap(sheet => sheet.crews);
  const assignments = crews.flatMap(crew => crew.assignments);
  const types = key => [...new Set(assignments.map(row =>
    row[key] === null ? "null" : typeof row[key]))];
  console.log(JSON.stringify({
    validEnvelope: true,
    paging: payload.paging,
    sheetCount: payload.sheets.length,
    crewCount: crews.length,
    assignmentCount: assignments.length,
    workerIdTypes: types("worker_id"),
    employeeIdTypes: types("worker_empid"),
    note: payload.sheets.length ? "Populated sample; not a full export audit" : "Valid empty page; no populated records verified",
  }, null, 2));
})().catch(error => {
  // Only locally written stage explanations reach stderr, never remote bodies.
  console.error(error.message);
  process.exitCode = 1;
});
NODE
```

Keep shell tracing (`set -x`) disabled. Do not replace the in-memory exchanges
with commands that print tokens or place secret values in process arguments.
Create fresh tokens for each check rather than reusing examples from chat.

## Interpret the response

HTTP 200 alone does not establish application success. Check both
`success === true` and `data.success === true`.

- Sheet records: `data.data.sheets`
- Pagination: `data.data.paging`
- `paging.total_records`: **string**
- `paging.page`, `paging.limit`, `paging.offset`: **numbers**
- `sheets[].count`: **string**, for example `"7 / 10"`
- `sheets[].crews[].assignments`: **array**

Record observed identifier types instead of assuming they match whichever
source branch happens to be checked out locally. In the verified UAT sample,
assignment `worker_id` values were numbers and `worker_empid` values were
strings. Nulls are valid in optional fields.

### Verification on 2026-12-06

All three stages returned HTTP 200 with the corrected JSON export request.
The page had both success flags set and the expected envelope:

- Matching sheet count: **6,186** (returned as `"6186"`)
- Requested page: **0**, limit: **1**, offset: **0**
- Sample: **1 sheet, 2 crews, 7 assignments**

These are a dated observation, not assertions about future data counts.
This verifies authentication, routing and one populated export page; it does
not prove every sheet is valid or that the external consuming parser accepts it.
No tokens, names, worker identifiers or raw records are retained here.

## Common failures

| Result | Check |
| --- | --- |
| Entra token failure | Tenant, application credentials, scope and identity-provider permissions. |
| Freeman exchange failure | Use a fresh Entra `access_token`, the JSON field `entraToken` and the intentional `dev.api` endpoint. |
| `MISSING_CREDENTIALS` | Send the Sirius UAT `X-WS-Client-ID`; bearer authentication alone cannot identify the Sirius client. Also verify that client's authentication-provider selection. |
| Bearer refusal | Use Freeman's `accessToken`, not Entra's token; omit literal surrounding quotes and obtain fresh tokens if expired. |
| `INVALID_BODY` | Send the four-string JSON array with `Content-Type: application/json`, not an empty body or a plain filter object. |
| `SERVICE_ROLE_NOT_ASSIGNED` | The request reached the wrong container role; this is routing/configuration, not an export payload failure. |
| HTTP 200 but unexpected nesting | Inspect both success flags and the exact `data.data` payload path before blaming the consumer. |

If full server-side evidence is needed, enable Debug **and** the separately
enabled **Oneoff Log Full Webservice Requests** configuration briefly on a
deployment containing that tool. Inspect private System Logs module
`webservice_debug`, then disable the configuration. Debug alone does not
activate that capture; older deployments may not contain the plugin yet.
