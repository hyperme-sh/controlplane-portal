import { browserCrashConsent, type BrowserCrashConsent, type BrowserCrashInput, type BrowserCrashKind } from "./browser-crash-contract";
export type CrashView = { consent: BrowserCrashConsent | null; enabled: boolean; busy: boolean; message: string };
export type CrashTransport = (input: BrowserCrashInput, signal: AbortSignal) => Promise<unknown>;
export function crashTransport(tenant: string): CrashTransport {
  return async (input, signal) => {
    const result = await fetch("/api/diagnostics/browser-crashes", { method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-Tenant-ID": tenant }, body: JSON.stringify(input), signal, cache: "no-store" });
    if (!result.ok) throw Error("Crash reporting unavailable");
    return result.json();
  };
}
export type LocalCrashRefusal = { read: () => boolean; write: (stopped: boolean) => void };
export function localCrashRefusal(subject: string, tenant: string, storage: Storage): LocalCrashRefusal {
  const key = `portal.crash-refusal.v1:${encodeURIComponent(subject)}:${encodeURIComponent(tenant)}`;
  return { read: () => storage.getItem(key) !== null,
    write: stopped => { if (stopped) storage.setItem(key, "stopped"); else storage.removeItem(key); } };
}
export class BrowserCrashClient {
  private epoch = 0;
  private disposed = false;
  private stopped = false;
  private pending = new Set<AbortController>();
  private sending = false;
  private count = 0;
  private windowStart = 0;
  view: CrashView = { consent: null, enabled: false, busy: false, message: "" };
  constructor(private transport: CrashTransport, private changed: (view: CrashView) => void,
    private current: () => boolean = () => true, private refusal?: LocalCrashRefusal) {
    try { this.stopped = refusal?.read() ?? false; } catch { this.stopped = true; }
  }
  private publish(update: Partial<CrashView>) { this.view = { ...this.view, ...update }; if (!this.disposed) this.changed(this.view); }
  private valid(epoch: number) { return !this.disposed && this.current() && epoch === this.epoch; }
  private cancel() { this.epoch++; for (const request of this.pending) request.abort(); this.pending.clear(); this.sending = false; }
  private async call(input: BrowserCrashInput) {
    const request = new AbortController(); this.pending.add(request);
    const timer = setTimeout(() => request.abort(), 20000);
    try { return await this.transport(input, request.signal); } finally { clearTimeout(timer); this.pending.delete(request); }
  }
  async load() {
    this.cancel(); const epoch = this.epoch;
    if (!this.valid(epoch)) return;
    this.publish({ enabled: false, busy: true });
    try {
      const consent = browserCrashConsent.parse(await this.call({ action: "read" }));
      if (this.valid(epoch)) this.publish({ consent, enabled: consent.enabled && !this.stopped, busy: false, message: "" });
    } catch { if (this.valid(epoch)) this.publish({ consent: null, enabled: false, busy: false, message: "Crash reporting is unavailable." }); }
  }
  async setConsent(enabled: boolean) {
    // Refusal is immediate, including when synchronization fails or was pending.
    this.cancel(); this.stopped = true; const epoch = this.epoch;
    if (!enabled) { try { this.refusal?.write(true); } catch { /* Stay stopped; server withdrawal still matters. */ } }
    if (!this.valid(epoch)) return;
    this.publish({ enabled: false, busy: true, message: "" });
    try {
      const fresh = browserCrashConsent.parse(await this.call({ action: "read" }));
      if (!this.valid(epoch)) return;
      const consent = browserCrashConsent.parse(await this.call({ action: "consent", scope: fresh.scope,
        expected_revision: fresh.revision, enabled }));
      if (!this.valid(epoch)) return;
      if (consent.scope !== fresh.scope || consent.enabled !== enabled || consent.revision <= fresh.revision) throw Error();
      if (enabled) this.refusal?.write(false);
      this.stopped = !enabled;
      this.publish({ consent, enabled, busy: false, message: enabled ? "Crash reporting enabled." : "Crash reporting stopped." });
    } catch { if (this.valid(epoch)) this.publish({ enabled: false, busy: false,
      message: enabled ? "Crash reporting could not be enabled." : "Stopped locally. Server withdrawal is unconfirmed; retry withdrawal." }); }
  }
  async capture(kind: BrowserCrashKind) {
    const epoch = this.epoch, consent = this.view.consent;
    if (!this.valid(epoch) || !this.view.enabled || !consent || this.sending || this.stopped) return;
    const now = Date.now(); if (now - this.windowStart >= 60000) { this.windowStart = now; this.count = 0; }
    if (this.count >= 5) return;
    this.count++; this.sending = true;
    try {
      const result = await this.call({ action: "report", scope: consent.scope, consent_revision: consent.revision, kind }) as { state?: unknown };
      if (!this.valid(epoch)) return;
      if (result?.state !== "submitted") this.publish({ enabled: false, message: "Crash delivery is unconfirmed. No automatic retry." });
    } catch { if (this.valid(epoch)) this.publish({ enabled: false, message: "Crash delivery is unconfirmed. No automatic retry." }); }
    finally { if (this.valid(epoch)) this.sending = false; }
  }
  synchronizeLocalRefusal() {
    try { if (!this.refusal?.read()) return; } catch { /* Storage failure refuses collection. */ }
    this.stopped = true; this.stopLocally(); void this.load();
  }
  stopLocally() { this.cancel(); this.publish({ enabled: false, busy: false }); }
  dispose() { this.disposed = true; this.cancel(); this.view = { ...this.view, enabled: false }; }
}
export const BROWSER_RENDER_CRASH = "portal-consented-render-crash";
export function installConsentedCrashListeners(client: BrowserCrashClient, target: Window = window) {
  // Error objects are never read or passed into this reporter.
  const error = () => { void client.capture("unhandled-error"); };
  const rejection = () => { void client.capture("unhandled-rejection"); };
  const render = () => { void client.capture("render-error"); };
  const hide = () => client.stopLocally();
  const show = () => { void client.load(); };
  target.addEventListener("error", error); target.addEventListener("unhandledrejection", rejection);
  target.addEventListener(BROWSER_RENDER_CRASH, render); target.addEventListener("pagehide", hide);
  target.addEventListener("pageshow", show);
  return () => { target.removeEventListener("error", error); target.removeEventListener("unhandledrejection", rejection);
    target.removeEventListener(BROWSER_RENDER_CRASH, render); target.removeEventListener("pagehide", hide); target.removeEventListener("pageshow", show); };
}
