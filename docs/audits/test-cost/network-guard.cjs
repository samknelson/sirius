// Defense in depth for the curated audit sample; NOT a general sandbox.
// Clean environment and reviewed self-contained fixtures are also required.
const net = require("node:net");
const { syncBuiltinESMExports } = require("node:module");
const original = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const options = typeof first === "object" ? first
    : typeof first === "string" && first.startsWith("/") ? { path: first }
    : { port: first, host: args[1] };
  const socket = options.path;
  const host = options.host ?? "localhost";
  if (socket) {
    if (!socket.startsWith("/tmp/") && !socket.startsWith(process.env.TMPDIR + "/")) {
      throw new Error("AUDIT: refused non-disposable Unix socket");
    }
  } else if (!["127.0.0.1", "::1", "localhost"].includes(host)) {
    throw new Error("AUDIT: refused outbound network connection");
  }
  return original.apply(this, args);
};
syncBuiltinESMExports();
