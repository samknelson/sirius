import assert from "node:assert/strict";
import "../../components/contract-chat/server/plugins/wc-vendors/plugins/contract-chat-foray";
import "../../components/contract-chat/server/plugins/wc-vendors/plugins/contract-chat-dummy";
import { getWcVendorHandler } from "../../server/plugins/wc-vendors/registry";

const calls: string[] = [];
const context = {
  credential: { value: "synthetic-native-token" },
  config: { data: {} },
  http: { async fetch(url: string, init: RequestInit) {
    calls.push(url);
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer synthetic-native-token");
    return new Response(JSON.stringify({ contracts: [] }));
  } },
};
const test = getWcVendorHandler("contract-chat-foray", "service.test-connection")!;
assert.equal((await test(context as never, undefined as never) as any).status, "connected");
assert.deepEqual(calls, ["https://cba-service.foray-consulting.workers.dev/v1/contracts"]);
const dummy = getWcVendorHandler("contract-chat-dummy", "contract.chat.ask")!;
const result = await dummy(context as never, {
  contractId: "synthetic-contract", role: "member", messages: [{ role: "user", content: "Breaks?" }],
} as never) as any;
assert.equal(result.status, "ok");
assert.equal(result.costUsd, 0);
assert.equal(calls.length, 1);
console.log("Native production-format ESM adapter smoke passed; no network calls.");
