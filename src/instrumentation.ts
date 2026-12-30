import type { Instrumentation } from "next";
import { sendCrash, serverCrashReport } from "./lib/crash-server";

export const onRequestError: Instrumentation.onRequestError = async (error) => {
  // Never pass Next's error, request headers or request path to telemetry.
  await sendCrash(serverCrashReport(error));
};

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE !== "phase-production-build") {
      const { portalSecret } = await import("./lib/portal-secret");
      for (const name of ["portal_auth", "portal_support", "portal_device_transfer", "portal_keycloak"] as const) portalSecret(name);
    }
    if (process.env.PORTAL_RUNTIME === "worker") return;
    const { installProcessCrashMonitor } = await import("./lib/crash-process");
    installProcessCrashMonitor();
  }
}
