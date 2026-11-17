import { crashReport, releaseTag, type ReleaseTag, type CrashKind, type UpstreamTag } from "./crash-contract";
import { BROWSER_RENDER_CRASH } from "./browser-crash-client";
import { PUBLIC_CONFIG_ELEMENT_ID, publicSetting } from "./public-runtime-config";

let cachedRelease: ReleaseTag | undefined;
export function browserReleaseTag(): ReleaseTag {
  if (typeof document !== "undefined" && document.getElementById(PUBLIC_CONFIG_ELEMENT_ID)) {
    cachedRelease = releaseTag(publicSetting("NEXT_PUBLIC_PORTAL_RELEASE_VERSION"), publicSetting("NEXT_PUBLIC_PORTAL_RELEASE_COLOR"));
  }
  // Literal env access is inlined into this exact browser bundle by Next.
  // It survives a replacement root layout, including failure before hydration.
  const built = releaseTag(process.env.NEXT_PUBLIC_PORTAL_BUILD_REVISION, undefined);
  return cachedRelease && (cachedRelease.version || cachedRelease.color) ? cachedRelease : built;
}

const related = new WeakMap<object, UpstreamTag>();
export function associateCrash(error: unknown, upstream: UpstreamTag) {
  if (error && typeof error === "object") related.set(error, upstream);
}
export function crashUpstream(error: unknown) {
  return error && typeof error === "object" ? related.get(error) : undefined;
}
export function reportBrowserCrash(kind: CrashKind, error?: unknown, upstream?: UpstreamTag) {
  if (typeof window === "undefined") return;
  if (kind === "render-error") window.dispatchEvent(new Event(BROWSER_RENDER_CRASH));
  const peer = upstream ?? crashUpstream(error);
  const report = crashReport("browser", kind, browserReleaseTag(), peer);
  // No telemetry recursion: this deliberately does not use serviceFetch.
  try {
    void fetch("/api/diagnostics/crashes", { method: "POST", credentials: "omit", keepalive: true,
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(report) }).catch(() => {});
  } catch { /* Reporting must not replace the original failure. */ }
}
export function installBrowserCrashReporting() {
  browserReleaseTag();
  const error = (event: ErrorEvent) => reportBrowserCrash("unhandled-error", event.error);
  const rejection = (event: PromiseRejectionEvent) => reportBrowserCrash("unhandled-rejection", event.reason);
  window.addEventListener("error", error);
  window.addEventListener("unhandledrejection", rejection);
  return () => {
    window.removeEventListener("error", error);
    window.removeEventListener("unhandledrejection", rejection);
  };
}
