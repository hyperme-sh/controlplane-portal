import type { Instrumentation } from "next";
import { sendCrash, serverCrashReport } from "./lib/crash-server";

export const onRequestError: Instrumentation.onRequestError = async (error) => {
  // Never pass Next's error, request headers or request path to telemetry.
  await sendCrash(serverCrashReport(error));
};

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { installProcessCrashMonitor } = await import("./lib/crash-process");
    installProcessCrashMonitor();
  }
}
