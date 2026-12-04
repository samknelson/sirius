// server/modules/webservices/local-test-access.ts
import { randomBytes, timingSafeEqual } from "node:crypto";
var LOCAL_WS_TEST_HEADER = "x-internal-ws-test";
var token = randomBytes(32).toString("hex");
var tokenBytes = Buffer.from(token);
function localWsTestToken() {
  return token;
}
function isLocalWsTestRequest(req) {
  const supplied = req.get(LOCAL_WS_TEST_HEADER);
  return req.socket.remoteAddress === "127.0.0.1" && typeof supplied === "string" && supplied.length === token.length && timingSafeEqual(Buffer.from(supplied), tokenBytes);
}

export {
  LOCAL_WS_TEST_HEADER,
  localWsTestToken,
  isLocalWsTestRequest
};
