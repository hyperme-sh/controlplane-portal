import { lstat, realpath } from "node:fs/promises";
import { createConnection } from "node:net";
import { dirname, isAbsolute } from "node:path";
import { requireValue } from "./fresh-renter-contract.mjs";
import { recoveryStore } from "./fresh-renter-recovery.mjs";

const limit = 8192;
const isRevision = value => value === null || (typeof value === "string" && /^[0-9a-f]{64}$/.test(value));

function request(path, operation) {
  const data = JSON.stringify(operation) + "\n";
  requireValue(Buffer.byteLength(data) <= limit, "Oversized renter checkpoint request");
  return new Promise((resolve, reject) => {
    const socket = createConnection(path);
    const fail = () => {
      socket.destroy();
      reject(new Error("Private renter checkpoint unavailable"));
    };
    let size = 0;
    const chunks = [];
    socket.setTimeout(40_000, fail);
    socket.once("error", fail);
    socket.once("end", fail);
    socket.once("connect", () => socket.write(data));
    socket.on("data", chunk => {
      size += chunk.length;
      if (size > limit) return fail();
      chunks.push(chunk);
      if (!chunk.includes(10)) return;
      try {
        const line = Buffer.concat(chunks);
        requireValue(line.indexOf(10) === line.length - 1, "Invalid renter checkpoint response");
        const result = JSON.parse(line.toString("utf8"));
        requireValue(result && typeof result === "object" && !Array.isArray(result), "Invalid renter owner response");
        socket.destroy();
        resolve(result);
      } catch {
        fail();
      }
    });
  });
}

export async function openRecoveryStore(env) {
  const path = env.PORTAL_FRESH_RENTER_RECOVERY_SOCKET;
  if (!path) return recoveryStore(env.PORTAL_FRESH_RENTER_RECOVERY_DIR);
  requireValue(!env.PORTAL_FRESH_RENTER_RECOVERY_DIR && isAbsolute(path), "One private recovery binding required");
  const parent = dirname(path);
  requireValue(await realpath(parent) === parent, "Private renter checkpoint directory required");
  const directory = await lstat(parent);
  const socket = await lstat(path);
  requireValue(directory.isDirectory() && directory.uid === process.getuid() && (directory.mode & 0o777) === 0o700
    && socket.isSocket() && socket.uid === process.getuid() && (socket.mode & 0o777) === 0o600,
  "Private renter checkpoint socket required");

  let revision;
  let vacant;
  return {
    async read() {
      const result = await request(path, { action: "read" });
      requireValue(Object.keys(result).length === 2 && isRevision(result.revision) && Object.hasOwn(result, "state")
        && (result.state === null || (result.revision && typeof result.state === "object" && !Array.isArray(result.state))),
      "Invalid renter checkpoint response");
      revision = result.revision;
      vacant = result.state === null;
      return result.state;
    },
    async save(state, { initial = false } = {}) {
      requireValue(revision !== undefined && initial === vacant, "Unexpected renter checkpoint write");
      const result = await request(path, { action: "write", expected: revision, state });
      requireValue(result.revision && isRevision(result.revision) && Object.keys(result).length === 1, "Invalid renter checkpoint revision");
      revision = result.revision;
      vacant = false;
    },
    async clear() {
      requireValue(revision && !vacant, "Unexpected renter checkpoint removal");
      const result = await request(path, { action: "clear", expected: revision });
      requireValue(result.revision && isRevision(result.revision) && Object.keys(result).length === 1, "Invalid renter checkpoint revision");
      revision = result.revision;
      vacant = true;
    },
    async prepareCleanup() {
      const result = await request(path, { action: "prepare_cleanup" });
      requireValue(Object.keys(result).length === 1 && result.status === "ready", "Private TEST closure is unavailable");
    },
    async markSignup(binding) {
      requireValue(revision && !vacant, "Fresh renter checkpoint required");
      const result = await request(path, { action: "mark_signup", expected: revision, binding });
      requireValue(Object.keys(result).length === 1 && result.status === "marker_verified", "Disposable renter marker unverified");
    },
    async close() {},
  };
}
