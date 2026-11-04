import { publicSetting } from "@/lib/public-runtime-config";

import { sha256 } from "@noble/hashes/sha256";

export const MODEL_LIMIT = 50_000_000_000;
const HASH_BLOCK = 8 * 1024 * 1024;
export type PrivateModel = {
  revision_id: string; name: string; license: string;
  files: { name: string; size_bytes: number; sha256: string }[];
  state: string; scan_status: string;
  inspection: { status?: string; reason?: string; architecture?: string; context_length?: number; interfaces?: string[] } | null;
  retain_until?: string | null; retention_hold?: boolean;
};
export type UploadGrant = { expires_at: string; files: { name: string; upload_url: string; upload_token: string; block_bytes: number }[] };

export async function hashModel(file: File, signal: AbortSignal, progress: (fraction: number) => void) {
  if (!file.size || file.size > MODEL_LIMIT || !file.name.toLowerCase().endsWith(".gguf")) throw new Error("Choose one GGUF model up to 50 GB. Larger models are v1+.");
  if (file.name.length > 128 || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(file.name)) throw new Error("Rename the file using ASCII letters, digits, dots, underscores or hyphens, starting with a letter or digit, and at most 128 characters.");
  const hash = sha256.create();
  for (let offset = 0; offset < file.size; offset += HASH_BLOCK) {
    signal.throwIfAborted();
    hash.update(new Uint8Array(await file.slice(offset, offset + HASH_BLOCK).arrayBuffer()));
    progress(Math.min(1, (offset + HASH_BLOCK) / file.size));
  }
  signal.throwIfAborted();
  return Array.from(hash.digest(), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

class UploadRejected extends Error {
  constructor(public status: number) { super(`Model upload could not continue (${status}).`); }
}

export async function uploadModel(file: File, revision: PrivateModel, tenant: string,
  getGrant: () => Promise<UploadGrant>, signal: AbortSignal, progress: (fraction: number) => void) {
  const declared = revision.files[0];
  if (revision.files.length !== 1 || declared.name !== file.name || declared.size_bytes !== file.size) throw new Error("Reselect the exact file declared for this revision.");
  const key = `hm-upload:${tenant}:${revision.revision_id}:${declared.sha256}`;
  let cursor = Number(sessionStorage.getItem(key) ?? 0);
  signal.throwIfAborted();
  let grants = await getGrant();
  const select = () => {
    const grant = grants.files.find((entry) => entry.name === file.name);
    if (!grant || !grant.upload_token || grant.block_bytes !== HASH_BLOCK) throw new Error("A bounded model upload grant is required.");
    const url = new URL(grant.upload_url);
    const origin = publicSetting("NEXT_PUBLIC_HYPERMESH_MODEL_UPLOAD_ORIGIN") || "https://uploads.hyperme.sh";
    if (url.origin !== origin || url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
      url.pathname !== `/v1/uploads/${revision.revision_id}/files/0`) throw new Error("Model upload origin or file binding differs.");
    return grant;
  };
  const count = Math.ceil(file.size / HASH_BLOCK);
  if (!Number.isInteger(cursor) || cursor < 0 || cursor > count) cursor = 0;
  const send = async (suffix: string, body?: Blob) => {
    for (let attempt = 0; attempt < 4; attempt++) {
      signal.throwIfAborted();
      if (Date.parse(grants.expires_at) - Date.now() < 60_000) grants = await getGrant();
      const grant = select();
      const response = await fetch(grant.upload_url + suffix, { method: body ? "PUT" : "POST", body,
        signal, credentials: "omit", redirect: "error", cache: "no-store",
        headers: { Authorization: `Bearer ${grant.upload_token}`, ...(body ? { "Content-Type": "application/octet-stream" } : {}) } });
      if (response.ok) return response.json() as Promise<{ committed: boolean }>;
      if (response.status === 401) { grants = await getGrant(); continue; }
      if (![409, 429, 500, 502, 503, 504].includes(response.status)) throw new UploadRejected(response.status);
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
    throw new Error("Model upload is interrupted. Reselect this file and resume.");
  };
  for (let part = cursor; part < count; part++) {
    const response = await send(`/blocks/${part}`, file.slice(part * HASH_BLOCK, Math.min(file.size, (part + 1) * HASH_BLOCK)));
    sessionStorage.setItem(key, String(part + 1));
    progress((part + 1) / count);
    if (response.committed) break;
  }
  try { await send("/commit"); }
  catch (error) {
    if (error instanceof UploadRejected && [400, 413].includes(error.status)) sessionStorage.removeItem(key);
    throw error;
  }
  sessionStorage.removeItem(key);
}
