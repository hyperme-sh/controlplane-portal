import { sendCrash, serverCrashReport } from "./crash-server";

const installed = Symbol.for("controlplane.portal.crash-monitor");
export function installProcessCrashMonitor() {
  const state = globalThis as typeof globalThis & { [installed]?: boolean };
  if (state[installed]) return;
  state[installed] = true;
  // This observer does not suppress Node's normal fatal-exception exit.
  process.on("uncaughtExceptionMonitor", error => {
    const report = serverCrashReport(error);
    // Fatal exits cannot wait for network I/O. The platform's Azure Monitor
    // console sink receives the same closed-schema record synchronously.
    console.error(JSON.stringify(report));
    void sendCrash(report);
  });
}
