"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useTenant } from "@/lib/tenant-context";
import { BrowserCrashClient, crashTransport, installConsentedCrashListeners, localCrashRefusal, type CrashView } from "@/lib/browser-crash-client";
const initial: CrashView = { consent: null, enabled: false, busy: false, message: "" };
const Context = createContext<{ view: CrashView; setConsent: (enabled: boolean) => void } | null>(null);
export function BrowserCrashProvider({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession(); const { tenantId } = useTenant();
  const subject = session?.accountSubject;
  const key = status === "authenticated" && session?.accountSubject && !session.authError && tenantId
    ? `${session.accountSubject}:${tenantId}:${session.accessToken}` : "";
  const current = useRef(key); current.current = key;
  const client = useRef<BrowserCrashClient | null>(null);
  const [state, setState] = useState<{ key: string; view: CrashView }>({ key: "", view: initial });
  useEffect(() => {
    if (!key || !tenantId) return;
    const instance = new BrowserCrashClient(crashTransport(tenantId), view => setState({ key, view }), () => current.current === key,
      { read: () => localCrashRefusal(subject!, tenantId, window.localStorage).read(),
        write: stopped => localCrashRefusal(subject!, tenantId, window.localStorage).write(stopped) });
    const storage = () => instance.synchronizeLocalRefusal(); window.addEventListener("storage", storage);
    client.current = instance; const remove = installConsentedCrashListeners(instance); void instance.load();
    return () => { window.removeEventListener("storage", storage); remove(); instance.dispose(); if (client.current === instance) client.current = null; };
  }, [key, tenantId, subject]);
  return <Context.Provider value={{ view: state.key === key ? state.view : initial,
    setConsent: enabled => { if (key) void client.current?.setConsent(enabled); } }}>{children}</Context.Provider>;
}
export function BrowserCrashConsentPanel() {
  const state = useContext(Context);
  if (!state) return null;
  return <section aria-label="Crash reporting" className="space-y-3 rounded border p-4">
    <h2 className="text-lg font-semibold">Optional crash reports</h2>
    <p>Help diagnose Portal failures. With your permission, fixed error categories, event time and workspace/backend tags go to our self-hosted GlitchTip. No error text, stacks, URLs, prompts, file contents or cookies are sent.</p>
    <p>Reports are kept for up to seven days. Stopping prevents future reports; it does not delete existing reports. See <a className="underline" href="/privacy-requests">Privacy requests</a> for access or deletion.</p>
    <p role="status">{state.view.enabled ? "Crash reporting is on." : "Crash reporting is off."} {state.view.message}</p>
    <button className="rounded border px-3 py-2" disabled={state.view.busy || !state.view.consent || state.view.enabled} onClick={() => state.setConsent(true)}>Enable crash reports</button>
    <button className="ml-2 rounded border px-3 py-2" onClick={() => state.setConsent(false)}>Stop crash reports / retry withdrawal</button>
  </section>;
}
