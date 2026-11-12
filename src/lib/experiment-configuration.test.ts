import { afterEach, describe, expect, it, vi } from "vitest";
import { configurationRequest, configurationSchema, DraftValidationError, type Configuration } from "./experiment-configuration";
const tenant = "00000000-0000-4000-8000-000000000001";
const auth = { tenant, token: "private-session" };
const config: Configuration = { tenant, audience: "s3r.ch", sequence: 1, experiments: [] };
const reply = (body = config, status = 200) => new Response(JSON.stringify(body), { status, headers: { etag: `"${body.sequence}"` } });
afterEach(() => vi.unstubAllGlobals());
describe("experiment configuration transport", () => {
  it("uses selected tenant, exact preconditions and private requests", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(reply()).mockResolvedValueOnce(reply(config, 201))
      .mockResolvedValueOnce(reply({ ...config, sequence: 2 })); vi.stubGlobal("fetch", fetch);
    const signal = new AbortController().signal;
    expect(await configurationRequest(auth, "s3r.ch", signal)).toEqual(config);
    await configurationRequest(auth, "s3r.ch", signal, { previous: null, experiments: [] });
    await configurationRequest(auth, "s3r.ch", signal, { previous: 1, experiments: [] });
    expect(fetch.mock.calls[0][0]).toContain("/api/v1/storage/tenant/experiments/s3r.ch");
    expect(fetch.mock.calls[0][1]).toMatchObject({ credentials: "omit", cache: "no-store", redirect: "error", signal,
      headers: { Authorization: "Bearer private-session", "X-Tenant-ID": tenant } });
    expect(fetch.mock.calls[1][1].headers["If-None-Match"]).toBe("*");
    expect(fetch.mock.calls[2][1].headers["If-Match"]).toBe('"1"');
    expect(JSON.parse(fetch.mock.calls[2][1].body).sequence).toBe(2);
  });
  it.each([401, 403, 409, 412, 500])("does not expose server errors or retry status %i", async status => {
    const fetch = vi.fn().mockResolvedValue(new Response("private-provider-key", { status })); vi.stubGlobal("fetch", fetch);
    await expect(configurationRequest(auth, "s3r.ch", new AbortController().signal)).rejects.not.toThrow("private-provider-key");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("accepts an absent configuration only for reads", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(new Response(null, { status: 404 }))));
    expect(await configurationRequest(auth, "s3r.ch", new AbortController().signal)).toBeNull();
    await expect(configurationRequest(auth, "s3r.ch", new AbortController().signal, { previous: null, experiments: [] })).rejects.toThrow();
  });
  it.each([{ ...config, tenant: "00000000-0000-4000-8000-000000000002" }, { ...config, audience: "portal" },
    { ...config, secret: "private" }, { ...config, sequence: 1.5 }])("refuses mismatched or malformed responses", async body => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(body as Configuration)));
    await expect(configurationRequest(auth, "s3r.ch", new AbortController().signal)).rejects.toThrow();
  });
  it("refuses an oversized streamed response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("x".repeat(32769))));
    await expect(configurationRequest(auth, "s3r.ch", new AbortController().signal)).rejects.toThrow();
  });
  it("rejects invalid local policy without sending a request", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    await expect(configurationRequest(auth, "s3r.ch", new AbortController().signal,
      { previous: Number.MAX_SAFE_INTEGER, experiments: [] })).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("requires unique experiment names and bounded guardrails", () => {
    const row = { key: "welcome", control: "control", variants: ["control", "treatment"], weights: [0.5, 0.5],
      metrics: ["completed"], disabled: true, guardrails: [{ metric: "error_rate", maximum: 0.1, minimum_samples: 100, window_seconds: 300 }] };
    expect(configurationSchema.safeParse({ ...config, experiments: [row] }).success).toBe(true);
    for (const experiments of [[row, row], [{ ...row, weights: [0.5, 0.6] }], [{ ...row, variants: ["control", "control"] }],
      [{ ...row, guardrails: [{ ...row.guardrails[0], maximum: 2 }] }]])
      expect(configurationSchema.safeParse({ ...config, experiments }).success).toBe(false);
  });
});

it.each([404, 401, 403, 500])("cancels unused streaming response bodies for status %i", async status => {
  const cancel = vi.fn();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new ReadableStream({ cancel }), { status })));
  const result = configurationRequest(auth, "s3r.ch", new AbortController().signal);
  if (status === 404) expect(await result).toBeNull();
  else await expect(result).rejects.toThrow();
  expect(cancel).toHaveBeenCalledTimes(1);
});
it("marks pre-transport validation errors as safely editable", async () => {
  const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
  await expect(configurationRequest(auth, "s3r.ch", new AbortController().signal,
    { previous: Number.MAX_SAFE_INTEGER, experiments: [] })).rejects.toBeInstanceOf(DraftValidationError);
  expect(fetch).not.toHaveBeenCalled();
});
