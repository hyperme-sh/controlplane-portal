import { crashReport, type CrashKind, type UpstreamTag } from "./crash-contract";
import { publicSetting } from "./public-runtime-config";

const related = new WeakMap<object, UpstreamTag>();
export function associateCrash(error: unknown, upstream: UpstreamTag) {
  if (error && typeof error === "object") related.set(error, upstream);
}
export function crashUpstream(error: unknown) {
  return error && typeof error === "object" ? related.get(error) : undefined;
}
export function reportBrowserCrash(kind: CrashKind, error?: unknown, upstream?: UpstreamTag) {
  if (typeof window === "undefined") return;
  const peer = upstream ?? crashUpstream(error);
  const report = crashReport("browser", kind, {
    version: publicSetting("NEXT_PUBLIC_PORTAL_RELEASE_VERSION"),
    color: publicSetting("NEXT_PUBLIC_PORTAL_RELEASE_COLOR"),
  }, peer);
  // No telemetry recursion: this deliberately does not use serviceFetch.
  try {
    void fetch("/api/diagnostics/crashes", { method: "POST", credentials: "omit", keepalive: true,
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(report) }).catch(() => {});
  } catch { /* Reporting must not replace the original failure. */ }
}
export function installBrowserCrashReporting() {
  const error = (event: ErrorEvent) => reportBrowserCrash("unhandled-error", event.error);
  const rejection = (event: PromiseRejectionEvent) => reportBrowserCrash("unhandled-rejection", event.reason);
  window.addEventListener("error", error);
  window.addEventListener("unhandledrejection", rejection);
  return () => {
    window.removeEventListener("error", error);
    window.removeEventListener("unhandledrejection", rejection);
  };
}
