import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { link, open, readdir, realpath, rename, unlink } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { matchesLease, requireValue, uuid } from "./fresh-renter-contract.mjs";

const file = "portal-fresh-renter.json";
export const recoveryRun = /^[1-9]\d{0,19}$/;
const catalog = /^[a-z0-9][a-z0-9._-]{0,127}$/;
const renterEmail = /^nightly-renter-([0-9a-f-]{36})@test\.hyperme\.sh$/;
const isUUID = value => typeof value === "string" && uuid.test(value);

function privateState(state) {
  requireValue(state?.version === 1 && typeof state.runId === "string" && recoveryRun.test(state.runId)
    && typeof state.identity?.email === "string" && isUUID(renterEmail.exec(state.identity.email)?.[1])
    && typeof state.identity.password === "string" && /^[\w-]{43}Aa1-$/.test(state.identity.password)
    && (state.accountSubject === null
      || (typeof state.accountSubject === "string" && state.accountSubject.length > 0 && state.accountSubject.length <= 512))
    && typeof state.closureAccepted === "boolean" && (!state.closureAccepted || state.accountSubject), "Invalid private renter checkpoint");
  const offer = state.offer;
  requireValue((offer === null || (offer && state.accountSubject && !state.closureAccepted
    && isUUID(offer.tenantId) && isUUID(offer.organizationId) && isUUID(offer.deviceId)
    && typeof offer.catalogId === "string" && catalog.test(offer.catalogId) && (offer.id === null || isUUID(offer.id)))),
  "Invalid private lease checkpoint");
  return state;
}

export async function recoveryStore(directory) {
  requireValue(typeof directory === "string" && isAbsolute(directory)
    && await realpath(directory) === directory, "Private renter recovery directory required");
  const dir = await open(directory, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    const info = await dir.stat();
    requireValue(info.uid === process.getuid() && (info.mode & 0o777) === 0o700,
      "Private renter recovery directory required");
    // Anchor each operation to the opened directory on the Linux CI runner.
    const root = join("/proc/self/fd", String(dir.fd));
    const path = join(root, file);
    // A runner can die before publishing its draft. Only the atomic checkpoint is recoverable.
    const stale = (await readdir(root)).filter(name => name.startsWith(file + ".")
      && isUUID(name.slice(file.length + 1)));
    for (const name of stale) await unlink(join(root, name));
    if (stale.length) await dir.sync();
    return {
      async read() {
        let handle;
        try {
          handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        } catch (error) {
          if (error.code === "ENOENT") return null;
          throw error;
        }
        try {
          const info = await handle.stat();
          requireValue(info.isFile() && info.uid === process.getuid() && (info.mode & 0o777) === 0o600
            && info.size > 0 && info.size <= 4096, "Invalid private renter checkpoint file");
          return privateState(JSON.parse(await handle.readFile("utf8")));
        } finally {
          await handle.close();
        }
      },
      async save(state, { initial = false } = {}) {
        privateState(state);
        const draft = path + "." + randomUUID();
        const handle = await open(draft, "wx", 0o600);
        try {
          await handle.writeFile(JSON.stringify(state), "utf8");
          await handle.sync();
          await handle.close();
          if (initial) await link(draft, path);
          else await rename(draft, path);
          await dir.sync();
        } finally {
          await handle.close();
          await unlink(draft).catch(error => {
            if (error.code !== "ENOENT") throw error;
          });
        }
      },
      async clear() {
        await unlink(path);
        await dir.sync();
      },
      close: () => dir.close(),
    };
  } catch (error) {
    await dir.close();
    throw error;
  }
}

export function renterOffer(headers, body, { deviceId, catalogId }) {
  const tenantId = headers["x-tenant-id"];
  const bearer = headers.authorization?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i);
  requireValue(bearer && isUUID(tenantId), "Missing TEST offer authority");
  // Coordinates only. Plane authenticates the original bearer and each renewed session.
  const claims = JSON.parse(Buffer.from(bearer[1].split(".")[1], "base64url").toString("utf8"));
  requireValue(claims.scope_kind === "organization" && claims.purpose === "organization" && isUUID(claims.organization_id)
    && claims.tenant_id === tenantId && body?.kind === "p2_loaded_model"
    && body.purpose === "renter" && body.catalog_id === catalogId && body.device_id === deviceId,
  "Unexpected TEST offer scope");
  return { tenantId, organizationId: claims.organization_id, deviceId, catalogId, id: null };
}

export function locateRenterOffer(rows, offer, { allowMissing = false } = {}) {
  requireValue(Array.isArray(rows), "TEST renter lease list unavailable");
  if (allowMissing && offer.id === null && rows.length === 0) return null;
  const matches = rows.filter(row => row?.tenant_id === offer.tenantId
    && row.renter_organization_id === offer.organizationId
    && matchesLease(row, offer.id ?? row.id, offer));
  requireValue(matches.length === 1, "TEST renter lease unavailable or ambiguous");
  return matches[0].id;
}

export async function settleRenter(store, state, cleanup, { finishLease, closeAccount }) {
  if (state.offer) {
    cleanup.lease = "failed";
    await finishLease(state.offer);
    await store.save({ ...state, offer: null });
    state.offer = null;
    cleanup.lease = "finished";
  }
  cleanup.account = "failed";
  if (!state.closureAccepted) {
    await closeAccount();
    await store.save({ ...state, closureAccepted: true });
    state.closureAccepted = true;
  }
  await store.clear();
  cleanup.account = "closure_accepted";
}
