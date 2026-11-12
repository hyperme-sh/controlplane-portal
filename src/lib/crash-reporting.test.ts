import { afterEach, describe, expect, it, vi } from "vitest";
import { crashReport, parseBrowserCrash, releaseTag } from "./crash-contract";
import { monitorDestination, monitorEnvelope, sendCrash, serverCrashReport } from "./crash-server";
import { associateCrash, browserReleaseTag, installBrowserCrashReporting, reportBrowserCrash } from "./crash-browser";

const portal = { version: "1.2.3-test.4", color: "blue" };
const upstream = { service: "payment" as const, version: "2.3.4", color: "canary" };
const key = "00000000-0000-0000-0000-000000000000";
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("closed crash contract", () => {
  it("keeps both release tags and recomputes incomplete attribution", () => {
    const report = crashReport("browser", "render-error", portal, upstream);
    expect(report.attribution).toBe("complete");
    expect(report.upstream).toEqual(upstream);
    for (const value of [crashReport("browser", "render-error", {}, upstream), crashReport("browser", "render-error", portal),
      crashReport("browser", "render-error", portal, { service: "payment" })]) {
      expect(parseBrowserCrash({ ...value, attribution: "complete" })?.attribution).toBe("incomplete");
    }
  });
  it.each(["email", "name", "userId", "cookie", "ip", "prompt", "message", "stack", "url"])("rejects extra %s data", field => {
    const report = crashReport("browser", "render-error", portal, upstream);
    expect(parseBrowserCrash({ ...report, [field]: "private" })).toBeNull();
    expect(parseBrowserCrash({ ...report, portal: { ...portal, [field]: "private" } })).toBeNull();
    expect(parseBrowserCrash({ ...report, upstream: { ...upstream, [field]: "private" } })).toBeNull();
  });
  it.each(["person@example.com", "https://private/path", "raw user id", "192.168.1.1", "aabbccdd-1234-5678-9012-123456789012"])("refuses arbitrary tag %s", value => {
    expect(releaseTag(value, value)).toEqual({});
  });
  it("never serializes error content or telemetry context", () => {
    const error = new Error("email=private@example.com prompt=private");
    associateCrash(error, upstream);
    vi.stubEnv("NEXT_PUBLIC_PORTAL_RELEASE_VERSION", portal.version);
    const envelope = monitorEnvelope(serverCrashReport(error), key);
    const serialized = JSON.stringify(envelope);
    expect(serialized).not.toMatch(/private|email|stack|cookie|userId/);
    expect(envelope.data.baseData.properties.upstream_version).toBe(upstream.version);
    expect(envelope.tags["ai.location.ip"]).toBe("0.0.0.0");
  });
});

it("uses only the configured Azure ingestion endpoint without redirects", async () => {
  expect(monitorDestination(`InstrumentationKey=${key};IngestionEndpoint=https://evil.example/`)).toBeNull();
  expect(monitorDestination(`InstrumentationKey=${key};IngestionEndpoint=http://eastus.in.applicationinsights.azure.com/`)).toBeNull();
  expect(monitorDestination(`InstrumentationKey=${key};IngestionEndpoint=https://user@eastus.in.applicationinsights.azure.com/`)).toBeNull();
  vi.stubEnv("APPLICATIONINSIGHTS_CONNECTION_STRING", `InstrumentationKey=${key};IngestionEndpoint=https://eastus.in.applicationinsights.azure.com/`);
  const transport = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", transport);
  expect(await sendCrash(crashReport("server", "server-error", portal, upstream))).toBe(true);
  expect(transport.mock.calls[0][0]).toBe("https://eastus.in.applicationinsights.azure.com/v2.1/track");
  expect(transport.mock.calls[0][1].redirect).toBe("error");
  transport.mockRejectedValue(new Error("private backend detail"));
  expect(await sendCrash(crashReport("server", "server-error", portal))).toBe(false);
});

it("sends browser categories without inspecting error values and removes listeners", () => {
  const transport = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", transport);
  vi.stubEnv("NEXT_PUBLIC_PORTAL_RELEASE_VERSION", portal.version);
  const add = vi.spyOn(window, "addEventListener");
  const remove = vi.spyOn(window, "removeEventListener");
  const cleanup = installBrowserCrashReporting();
  const listener = add.mock.calls.find(call => call[0] === "error")![1] as EventListener;
  const error = new Error("secret prompt and private@example.com");
  associateCrash(error, upstream);
  listener(new ErrorEvent("error", { error }));
  const payload = JSON.parse(transport.mock.calls[0][1].body);
  expect(payload.kind).toBe("unhandled-error");
  expect(payload.upstream).toEqual(upstream);
  expect(JSON.stringify(payload)).not.toContain("secret");
  cleanup();
  expect(remove).toHaveBeenCalledWith("error", listener);
  expect(transport).toHaveBeenCalledTimes(1);
  reportBrowserCrash("unhandled-rejection", "private raw rejection");
  expect(transport).toHaveBeenCalledTimes(2);
  expect(transport.mock.calls[1][1].body).not.toContain("private");
});


it("keeps the compiled release when the root error replaces all public configuration", () => {
  const revision = "a".repeat(40);
  vi.stubEnv("NEXT_PUBLIC_PORTAL_BUILD_REVISION", revision);
  document.getElementById("portal-public-config")?.remove();
  expect(browserReleaseTag()).toEqual({ version: revision });
  const transport = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", transport);
  reportBrowserCrash("render-error", new Error("private"), upstream);
  expect(JSON.parse(transport.mock.calls[0][1].body)).toMatchObject({ portal: { version: revision }, attribution: "complete" });
});

it("retains deployment tags after the public configuration element is removed", () => {
  const element = document.createElement("script");
  element.id = "portal-public-config";
  element.type = "application/json";
  element.textContent = JSON.stringify({ NEXT_PUBLIC_PORTAL_RELEASE_VERSION: "4.5.6", NEXT_PUBLIC_PORTAL_RELEASE_COLOR: "green" });
  document.body.appendChild(element);
  expect(browserReleaseTag()).toEqual({ version: "4.5.6", color: "green" });
  element.remove();
  expect(browserReleaseTag()).toEqual({ version: "4.5.6", color: "green" });
});
