import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express, { type Request, type Response } from "express";
import { EventEmitter } from "node:events";
import type { Server } from "node:http";
import type { PluginConfigWithSubsidiary } from "../../../server/storage/system/plugin-configs";
import { alterHooks } from "@shared/alter";
import { observeWebServiceRequest } from "../../../server/modules/webservices/observation";
import {
  captureWebServiceExchange, registerWebServiceCapture, WEB_SERVICE_CAPTURE_PLUGIN_ID,
} from "../server/webservices";

const state = vi.hoisted(() => ({
  enabled: false, configs: vi.fn(), log: vi.fn(), register: vi.fn(),
}));
vi.mock("../../../server/logger", () => ({ storageLogger: { info: state.log } }));
vi.mock("../../../server/plugins/_core/plugin-config-cache", () => ({ getEnabledConfigsForKind: state.configs }));
vi.mock("../../../server/plugins/system/oneoff/registry", () => ({ registerOneoffPlugin: state.register }));
vi.mock("../../../server/storage/transaction-context", async () => (await import("../../../tests/storage/fixtures/storage-mocks")).createTransactionContextMock({
  runOutsideTransaction: (fn: () => unknown) => fn(),
}));

let server: Server;
let base: string;
let plugin: { metadata: { id: string; singleton: boolean; requiredComponent: string } };
const longText = "export-data-".repeat(20000);
const captureConfig = (enabled: boolean) => ({
  config: { pluginId: WEB_SERVICE_CAPTURE_PLUGIN_ID, enabled },
} satisfies { config: Pick<PluginConfigWithSubsidiary["config"], "pluginId" | "enabled"> });
beforeAll(async () => {
  registerWebServiceCapture();
  plugin = state.register.mock.calls[0][0];
  alterHooks.close({ isKnown: () => true, isEnabled: () => state.enabled });
  const app = express();
  app.use(express.json({ limit: "1mb" }));
  app.use(observeWebServiceRequest);
  app.post("/export", (req, res) => res.json({
    success: true, data: { data: { paging: { total_records: "1", page: 0 }, sheets: [req.body] } },
  }));
  app.get("/stream", (_req, res) => {
    res.type("text");
    const unicode = Buffer.from("résumé");
    res.write(unicode.subarray(0, 2));
    res.write(unicode.subarray(2));
    res.end(longText);
  });
  app.post("/refused", (_req, res) => res.status(401).json({ error: "Unauthorized" }));
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => new Promise<void>((resolve, reject) => {
  server.close(error => error ? reject(error) : resolve());
  server.closeAllConnections();
}));
beforeEach(() => {
  state.enabled = true;
  state.log.mockReset();
  state.configs.mockReset().mockResolvedValue([captureConfig(true)]);
});

describe("explicit oneoff capture switch", () => {
  it("declares a Debug-owned singleton", () => {
    expect(plugin.metadata).toMatchObject({
      id: WEB_SERVICE_CAPTURE_PLUGIN_ID, singleton: true, requiredComponent: "debug",
    });
  });
  it("does nothing when Debug is disabled", async () => {
    state.enabled = false;
    expect((await fetch(`${base}/stream`)).status).toBe(200);
    expect(state.configs).not.toHaveBeenCalled();
    expect(state.log).not.toHaveBeenCalled();
  });
  it.each([{ configs: [] }, { configs: [captureConfig(false)] }])(
    "does not capture without an enabled configuration %#", async ({ configs }) => {
      state.configs.mockResolvedValue(configs);
      await (await fetch(`${base}/stream`)).text();
      expect(state.log).not.toHaveBeenCalled();
    },
  );
  it("follows configuration changes without restarting", async () => {
    await (await fetch(`${base}/stream`)).text();
    expect(state.log).toHaveBeenCalledTimes(1);
    state.configs.mockResolvedValue([]);
    await (await fetch(`${base}/stream`)).text();
    expect(state.log).toHaveBeenCalledTimes(1);
  });
  it("does not change responses when the configuration lookup fails", async () => {
    state.configs.mockRejectedValue(new Error("diagnostic lookup failure"));
    const response = await fetch(`${base}/stream`);
    expect(await response.text()).toBe(`résumé${longText}`);
    expect(state.log).not.toHaveBeenCalled();
  });
});

describe("private complete capture", () => {
  it("preserves the JSON envelope, types and complete request while masking credentials and echoes", async () => {
    const id = "public-canary-12345", secret = "private-canary-67890";
    const body = { label: "Example worker", worker_id: 123, text: longText, echo: secret, encoded: encodeURIComponent(secret), nested: { password: "another-secret" } };
    const response = await fetch(`${base}/export?filter=example&api_key=query-canary-123`, {
      method: "POST", headers: {
        "content-type": "application/json", "X-WS-Client-ID": id, "X-WS-Client-Secret": secret,
        cookie: "session=secret-cookie", authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      }, body: JSON.stringify(body),
    });
    const wireBody = await response.text();
    expect(JSON.parse(wireBody).data.data.sheets[0]).toEqual(body);
    expect(state.log).toHaveBeenCalledTimes(1);
    const entry = state.log.mock.calls[0][1];
    expect(entry).toMatchObject({ publishEvent: false, module: "webservice_debug", response: { status: 200, completed: true, captureFailed: false } });
    expect(entry).not.toHaveProperty("host_entity_id");
    expect(entry).not.toHaveProperty("entity_id");
    expect(entry.request.body.text).toBe(longText);
    expect(JSON.parse(entry.response.body).data.data.sheets[0].worker_id).toBe(123);
    expect(entry.request.query).toEqual({ filter: "example", api_key: "[REDACTED]" });
    const serialized = JSON.stringify(entry);
    for (const canary of [id, secret, "another-secret", "query-canary-123", "secret-cookie", Buffer.from(`${id}:${secret}`).toString("base64")]) {
      expect(serialized).not.toContain(canary);
    }
  });
  it("preserves streaming bytes and text well beyond ordinary preview limits", async () => {
    const response = await fetch(`${base}/stream`);
    expect(await response.text()).toBe(`résumé${longText}`);
    const entry = state.log.mock.calls[0][1];
    expect(entry.response.body).toBe(`résumé${longText}`);
    expect(entry.response.bodyBytes).toBe(Buffer.byteLength(`résumé${longText}`));
    expect(state.log).toHaveBeenCalledTimes(1);
  });
  it("captures authentication-style refusals too", async () => {
    expect((await fetch(`${base}/refused`, { method: "POST" })).status).toBe(401);
    expect(state.log.mock.calls[0][1].response).toMatchObject({ status: 401, completed: true, body: '{"error":"Unauthorized"}' });
  });
  it("does not turn a logging failure into a failed API response", async () => {
    state.log.mockImplementation(() => { throw new Error("private diagnostic failure"); });
    expect(await (await fetch(`${base}/stream`)).text()).toBe(`résumé${longText}`);
  });
  it("records an aborted stream once, explicitly incomplete", () => {
    const response = Object.assign(new EventEmitter(), {
      locals: {}, statusCode: 200, writableFinished: false,
      write: vi.fn(() => true), end: vi.fn(), getHeaders: () => ({}),
    }) as unknown as Response;
    captureWebServiceExchange({ headers: {}, query: {}, body: {}, method: "GET", originalUrl: "/api/ws/example/export" } as Request, response);
    response.write("partial");
    response.emit("close");
    response.emit("finish");
    expect(state.log).toHaveBeenCalledTimes(1);
    expect(state.log.mock.calls[0][1].response).toMatchObject({ completed: false, body: "partial" });
  });
});
