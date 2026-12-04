import {
  getRequestContext,
  init_request_context
} from "./chunk-7WLAAWRF.js";
import {
  init_logger,
  storageLogger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/file-transfer-client.ts
async function timedResult(fn) {
  const start = Date.now();
  try {
    const data = await fn();
    return { success: true, duration: Date.now() - start, data };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { success: false, duration: Date.now() - start, error: message };
  }
}
function logTestOperation(operation, destinationId, result, description) {
  const ctx = getRequestContext();
  const level = result.success ? "info" : "warn";
  const outcome = result.success ? "succeeded" : "failed";
  const desc = result.success ? `${description} \u2014 ${outcome} in ${result.duration}ms` : `${description} \u2014 ${outcome} in ${result.duration}ms: ${result.error}`;
  storageLogger.log(level, `SFTP test ${operation} ${outcome} (${result.duration}ms)`, {
    source: "sftp_test",
    module: "sftpClientDestinations",
    operation: `test_${operation}`,
    host_entity_id: destinationId,
    description: desc,
    duration: result.duration,
    user_id: ctx?.userId || null,
    user_email: ctx?.userEmail || null,
    ip_address: ctx?.ipAddress || null
  });
}
async function withSftpClient(conn, fn) {
  const SftpClient = (await import("ssh2-sftp-client")).default;
  const client = new SftpClient();
  const connectOpts = {
    host: conn.host,
    port: conn.port,
    username: conn.username || void 0,
    readyTimeout: 15e3
  };
  if (conn.privateKey) {
    connectOpts.privateKey = conn.privateKey;
    if (conn.passphrase) connectOpts.passphrase = conn.passphrase;
  } else if (conn.password) {
    connectOpts.password = conn.password;
  }
  try {
    await client.connect(connectOpts);
    return await fn(client);
  } finally {
    try {
      await client.end();
    } catch {
    }
  }
}
async function withFtpClient(conn, fn) {
  const { Client: FtpClientClass } = await import("basic-ftp");
  const client = new FtpClientClass();
  client.ftp.verbose = false;
  try {
    const accessOpts = {
      host: conn.host,
      port: conn.port,
      user: conn.username || void 0,
      password: conn.password || void 0,
      secure: conn.tlsMode === "explicit" ? true : conn.tlsMode === "implicit" ? "implicit" : false
    };
    await client.access(accessOpts);
    return await fn(client);
  } finally {
    client.close();
  }
}
async function testConnect(conn, destinationId) {
  const result = await timedResult(async () => {
    if (conn.protocol === "sftp") {
      return withSftpClient(conn, async (client) => {
        const cwd = await client.cwd();
        return {
          banner: `SFTP connection successful. Remote working directory: ${cwd}`,
          serverType: "SFTP"
        };
      });
    }
    return withFtpClient(conn, async (client) => {
      const pwd = await client.pwd();
      return {
        banner: `FTP connection successful. Remote working directory: ${pwd}`,
        serverType: "FTP"
      };
    });
  });
  logTestOperation("connect", destinationId, result, `Connect to ${conn.host}:${conn.port} via ${conn.protocol.toUpperCase()}`);
  return result;
}
async function testList(conn, remotePath, destinationId) {
  const result = await timedResult(async () => {
    if (conn.protocol === "sftp") {
      return withSftpClient(conn, async (client) => {
        const items = await client.list(remotePath || "/");
        return items.map((item) => ({
          name: item.name,
          type: item.type === "d" ? "directory" : item.type === "-" ? "file" : "unknown",
          size: item.size,
          modifiedAt: item.modifyTime ? new Date(item.modifyTime).toISOString() : null
        }));
      });
    }
    return withFtpClient(conn, async (client) => {
      const items = await client.list(remotePath || "/");
      return items.map((item) => ({
        name: item.name,
        type: item.isDirectory ? "directory" : item.isFile ? "file" : "unknown",
        size: item.size,
        modifiedAt: item.modifiedAt ? item.modifiedAt.toISOString() : null
      }));
    });
  });
  const itemCount = result.success && result.data ? result.data.length : 0;
  logTestOperation("list", destinationId, result, `List ${remotePath || "/"} (${itemCount} items)`);
  return result;
}
async function testCd(conn, remotePath, destinationId) {
  const result = await timedResult(async () => {
    if (conn.protocol === "sftp") {
      return withSftpClient(conn, async (client) => {
        const exists = await client.exists(remotePath);
        if (!exists || exists !== "d") {
          throw new Error(`Path does not exist or is not a directory: ${remotePath}`);
        }
        return { path: remotePath };
      });
    }
    return withFtpClient(conn, async (client) => {
      await client.cd(remotePath);
      const pwd = await client.pwd();
      return { path: pwd };
    });
  });
  logTestOperation("cd", destinationId, result, `Change directory to ${remotePath}`);
  return result;
}
async function testUpload(conn, remotePath, fileName, content, destinationId) {
  const result = await timedResult(async () => {
    if (conn.protocol === "sftp") {
      return withSftpClient(conn, async (client) => {
        const fullPath = remotePath.endsWith("/") ? `${remotePath}${fileName}` : `${remotePath}/${fileName}`;
        await client.put(content, fullPath);
        return { bytesWritten: content.length };
      });
    }
    return withFtpClient(conn, async (client) => {
      if (remotePath && remotePath !== "/") {
        await client.cd(remotePath);
      }
      const { Readable } = await import("stream");
      const readable = Readable.from(content);
      await client.uploadFrom(readable, fileName);
      return { bytesWritten: content.length };
    });
  });
  const bytesWritten = result.success && result.data ? result.data.bytesWritten : content.length;
  logTestOperation("upload", destinationId, result, `Upload ${fileName} (${bytesWritten} bytes) to ${remotePath}`);
  return result;
}
async function streamDownload(conn, remoteFilePath, destinationId, output) {
  const { pipeline } = await import("stream/promises");
  const { PassThrough } = await import("stream");
  const start = Date.now();
  let bytesTransferred = 0;
  const counter = new PassThrough();
  counter.on("data", (chunk) => {
    bytesTransferred += chunk.length;
  });
  try {
    if (conn.protocol === "sftp") {
      await withSftpClient(conn, async (client) => {
        const readStream = client.createReadStream(remoteFilePath);
        await pipeline(readStream, counter, output);
      });
    } else {
      await withFtpClient(conn, async (client) => {
        const ftpPass = new PassThrough();
        const pipelinePromise = pipeline(ftpPass, counter, output);
        try {
          await client.downloadTo(ftpPass, remoteFilePath);
          ftpPass.end();
        } catch (downloadErr) {
          ftpPass.destroy(downloadErr instanceof Error ? downloadErr : new Error(String(downloadErr)));
          await pipelinePromise.catch(() => {
          });
          throw downloadErr;
        }
        await pipelinePromise;
      });
    }
    const duration = Date.now() - start;
    logTestOperation("download", destinationId, {
      success: true,
      duration,
      data: { size: bytesTransferred }
    }, `Download ${remoteFilePath} (${bytesTransferred} bytes)`);
  } catch (err) {
    const duration = Date.now() - start;
    const message = err instanceof Error ? err.message : String(err);
    logTestOperation("download", destinationId, {
      success: false,
      duration,
      error: message
    }, `Download ${remoteFilePath} (${bytesTransferred} bytes)`);
    throw err;
  }
}
var init_file_transfer_client = __esm({
  "server/services/file-transfer-client.ts"() {
    init_logger();
    init_request_context();
  }
});

export {
  testConnect,
  testList,
  testCd,
  testUpload,
  streamDownload,
  init_file_transfer_client
};
