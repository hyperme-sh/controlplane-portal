import { Blob as NodeBlob, File as NodeFile } from "node:buffer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hashModel, uploadModel, type PrivateModel } from "./private-model-upload";

afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear(); });
const file = () => new NodeFile(["abc"], "weights.gguf") as unknown as File;
const model: PrivateModel = { revision_id: "model-id", name: "Model", license: "MIT", state: "uploading", scan_status: "pending", inspection: null,
  files: [{ name: "weights.gguf", size_bytes: 3, sha256: "hash" }] };
const grant = () => Promise.resolve({ expires_at: new Date(Date.now() + 900_000).toISOString(), files: [{ name: "weights.gguf", upload_url: "https://uploads.hyperme.sh/v1/uploads/model-id/files/0", upload_token: "scoped-upload-token", block_bytes: 8 * 1024 * 1024 }] });

describe("bounded private model browser upload", () => {
  it("hashes file slices without loading the complete model", async () => {
    const progress = vi.fn();
    expect(await hashModel(file(), new AbortController().signal, progress)).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(progress).toHaveBeenLastCalledWith(1);
  });
  it.each(["my weights.gguf", "模型.gguf", "weights(1).gguf", "-weights.gguf", "a".repeat(124) + ".gguf"])("rejects unsupported filename %s before reading bytes", async (name) => {
    const candidate = new NodeFile(["abc"], name) as unknown as File;
    const slice = vi.spyOn(candidate, "slice");
    await expect(hashModel(candidate, new AbortController().signal, vi.fn())).rejects.toThrow("Rename the file");
    expect(slice).not.toHaveBeenCalled();
  });
  it("sends only the scoped broker token and never portal credentials", async () => {
    const requests: RequestInit[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => { requests.push(init); return { ok: true, json: async () => ({ committed: false }) }; }));
    await uploadModel(file(), model, "tenant", grant, new AbortController().signal, vi.fn());
    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({ credentials: "omit", redirect: "error", headers: { Authorization: "Bearer scoped-upload-token", "Content-Type": "application/octet-stream" } });
    expect(Object.keys(requests[0].headers!)).toEqual(["Authorization", "Content-Type"]);
    expect((requests[0].body as NodeBlob).size).toBe(3);
    expect(sessionStorage.length).toBe(0);
  });
  it("refuses unexpected upload origins before sending private bytes", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const wrong = async () => { const value = await grant(); value.files[0].upload_url = "https://other.invalid/v1/uploads/model-id/files/0"; return value; };
    await expect(uploadModel(file(), model, "tenant", wrong, new AbortController().signal, vi.fn())).rejects.toThrow("origin");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("resumes acknowledged blocks without persisting credentials", async () => {
    sessionStorage.setItem("hm-upload:tenant:model-id:hash", "1");
    const fetch = vi.fn(async (_url: string) => ({ ok: true, json: async () => ({ committed: true }) })); vi.stubGlobal("fetch", fetch);
    await uploadModel(file(), model, "tenant", grant, new AbortController().signal, vi.fn());
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe("https://uploads.hyperme.sh/v1/uploads/model-id/files/0/commit");
  });
});


it("keeps acknowledged blocks after a lost commit response and resumes only commit", async () => {
  let commits = 0;
  const fetch = vi.fn(async (_url: string, init: RequestInit) => {
    if (init.method === "POST" && ++commits === 1) throw new TypeError("Network interruption");
    return { ok: true, json: async () => ({ committed: init.method === "POST" }) };
  });
  vi.stubGlobal("fetch", fetch);
  await expect(uploadModel(file(), model, "tenant", grant, new AbortController().signal, vi.fn())).rejects.toThrow("Network interruption");
  expect(sessionStorage.getItem("hm-upload:tenant:model-id:hash")).toBe("1");
  await uploadModel(file(), model, "tenant", grant, new AbortController().signal, vi.fn());
  expect(fetch.mock.calls.filter(([, init]) => init.method === "PUT")).toHaveLength(1);
  expect(commits).toBe(2);
  expect(sessionStorage.length).toBe(0);
});
