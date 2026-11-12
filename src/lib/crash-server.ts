import { crashUpstream } from "./crash-browser";
import { crashKinds, crashReport, type CrashReport, type UpstreamTag } from "./crash-contract";

export function serverCrashReport(error?: unknown, upstream?: UpstreamTag) {
  return crashReport("server", "server-error", {
    version: process.env.NEXT_PUBLIC_PORTAL_RELEASE_VERSION,
    color: process.env.NEXT_PUBLIC_PORTAL_RELEASE_COLOR,
  }, upstream ?? crashUpstream(error));
}

export function monitorDestination(connection: string | undefined) {
  const parts = new Map((connection || "").split(";").filter(Boolean).map(part => {
    const index = part.indexOf("=");
    return [part.slice(0, index).toLowerCase(), part.slice(index + 1)];
  }));
  const key = parts.get("instrumentationkey");
  if (!key || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key)) return null;
  try {
    const endpoint = new URL(parts.get("ingestionendpoint") || "https://dc.services.visualstudio.com/");
    const allowed = endpoint.hostname === "dc.services.visualstudio.com" || endpoint.hostname === "dc.applicationinsights.azure.com" ||
      endpoint.hostname.endsWith(".in.applicationinsights.azure.com");
    if (endpoint.protocol !== "https:" || !allowed || endpoint.username || endpoint.password || endpoint.port ||
        endpoint.search || endpoint.hash || endpoint.pathname !== "/") return null;
    return { key, url: new URL("v2.1/track", endpoint).toString() };
  } catch { return null; }
}

export function monitorEnvelope(input: CrashReport, key: string) {
  const report = crashReport(input.source === "browser" ? "browser" : "server",
    crashKinds.includes(input.kind) ? input.kind : "server-error", input.portal, input.upstream);
  return {
    ver: 1, name: "Microsoft.ApplicationInsights.Exception", time: new Date().toISOString(), sampleRate: 100, iKey: key,
    tags: { "ai.cloud.role": "controlplane-portal", "ai.location.ip": "0.0.0.0" },
    data: { baseType: "ExceptionData", baseData: { ver: 2, severityLevel: 3,
      exceptions: [{ id: 1, outerId: 0, typeName: "PortalError", message: report.kind, hasFullStack: false }],
      properties: { schema: report.schema, source: report.source, kind: report.kind, attribution: report.attribution,
        portal_version: report.portal.version || "", portal_color: report.portal.color || "",
        upstream_service: report.upstream?.service || "", upstream_version: report.upstream?.version || "",
        upstream_color: report.upstream?.color || "" },
    } },
  };
}

export async function sendCrash(report: CrashReport): Promise<boolean> {
  const destination = monitorDestination(process.env.APPLICATIONINSIGHTS_CONNECTION_STRING);
  if (!destination) return false;
  try {
    const response = await fetch(destination.url, { method: "POST", redirect: "error", cache: "no-store",
      signal: AbortSignal.timeout(3000), headers: { "Content-Type": "application/json" },
      body: JSON.stringify(monitorEnvelope(report, destination.key)) });
    return response.status === 200;
  } catch { return false; }
}
