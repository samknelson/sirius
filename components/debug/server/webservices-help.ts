import { alterHooks } from "@shared/alter";
import { systemHelpEntriesHook } from "../../../server/help/system";

export function registerWebServiceCaptureHelp(): void {
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "debug.webservices.help", component: "debug", priority: 10, metadata: {},
    description: "Explain private web-service captures in System Logs",
    alter: entries => [...entries, {
      id: "system:debug-webservice-capture" as const,
      paths: ["/config/logs", "/config/components", "/admin/oneoff", "/admin/plugin-configs/oneoff", "/admin/plugin-configs/oneoff/%"],
      summary: "Enable the Debug oneoff capture configuration briefly to record complete web-service exchanges in System Logs.",
      details: `
        <h3>Purpose</h3><p>Use private web-service captures to diagnose the actual request and response format without changing the caller.</p>
        <h3>Before you start</h3><p>You need admin access to component settings and System Logs. Captures may contain worker personal data and large exports. Restrict access and enable Debug only briefly.</p>
        <h3>How to use this page</h3><ol><li>Enable <strong>Debug</strong> in Components on the deployment that serves web-service traffic. Debug alone does not enable capture.</li><li>In the Oneoff plugin configurations, enable <strong>Oneoff Log Full Webservice Requests</strong>. The configuration starts disabled. Its <strong>Enabled</strong> switch controls capture; there is no background action to start or cancel. The optional <strong>Check capture status</strong> action only reports settings.</li><li>Reproduce the request.</li><li>Open <strong>System Logs</strong> and filter the module to <strong>webservice_debug</strong>. Open the log details to inspect the request and response.</li><li>Disable the oneoff configuration when finished; other Debug tools can remain enabled. Existing captures remain until removed by your log-retention policy.</li></ol>
        <h3>Results and status meanings</h3><p>Each entry contains the method, path, parsed query and request body, headers, HTTP status, full response text and duration. Credential fields and credential echoes are masked; ordinary payloads are not truncated. Completed is false for an interrupted response, which may contain only the bytes written before interruption. Capture failed means some response bytes could not be copied. Captures are private System Logs entries, not client-history entries or shared log events.</p>
        <h3>Limitations and common problems</h3><p>Only requests reaching the web-service dispatcher are captured, including its authentication and dispatch failures. Service-role refusals, earlier body-parser failures and upstream proxy failures are not captured. The request body is the parsed application body, not original network bytes; the response is application text before any compression. Debug and the oneoff configuration must both be enabled in the web-service process. Configuration changes follow the normal cross-process refresh, so allow that refresh before reproducing the request. Disabling capture does not delete existing logs or discard an exchange already being captured. Large or streaming responses consume additional memory while capture is enabled.</p>`,
    }],
  });
}
