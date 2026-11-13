"use client";
import { experimentHeadingVisible } from "@/lib/experiment-visibility";
import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useTenant } from "@/lib/tenant-context";
type Display = { tenant: string; variant: string; cohort: string; display: string; expiresAt: number };
async function request(body: unknown) {
  const response = await fetch("/api/experiments/consumer", { method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw Error("Experiments unavailable");
  return response.json();
}
export function ExperimentWelcome({ dashboard = false, controlHeading = "Your workspace" }: { dashboard?: boolean; controlHeading?: string }) {
  const { tenantId, initialized } = useTenant(), { status, data: session } = useSession();
  if (status === "loading" || initialized === false) return <div className="space-y-2"><h1 className="text-3xl font-semibold tracking-tight">{controlHeading}</h1></div>;
  const tenant = status === "authenticated" ? tenantId : null;
  // A tenant or session switch discards all client state before another scope
  // can render a cached decision. Server membership is checked independently.
  return <WelcomeScope key={`${tenant}:${status}:${session?.accountSubject ?? ""}`} tenant={tenant} authenticated={status === "authenticated"} dashboard={dashboard} controlHeading={controlHeading} />;
}
function WelcomeScope({ tenant, authenticated, dashboard, controlHeading }: { tenant: string | null; authenticated: boolean; dashboard: boolean; controlHeading: string }) {
  const [display, setDisplay] = useState<Display | null>(null), [consented, setConsented] = useState(false), [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const heading = useRef<HTMLHeadingElement>(null), generation = useRef(0), alive = useRef(true);
  const ids = useRef(new Map<string, { exposure: string; conversion: string }>());
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  function serialized(work: () => Promise<void>) { const next = chain.current.then(work, work); chain.current = next.catch(() => {}); return next; }
  useEffect(() => {
    alive.current = true; let pending = false; const currentGeneration = generation;
    const refresh = () => {
      if (pending) return; pending = true; const revision = generation.current;
      void serialized(async () => {
        try {
          const state = await request({ action: "status", tenant });
          if (!alive.current || revision !== generation.current) return;
          setEnabled(state.enabled === true); setConsented(state.consented === true);
          if (!state.enabled || !state.consented) { setDisplay(null); return; }
          const next = await request({ action: "evaluate", tenant });
          if (alive.current && revision === generation.current) setDisplay(next.display ? next : null);
        } catch { /* The independent expiry timer still returns to control. */ }
      }).finally(() => { pending = false; });
    };
    refresh(); const timer = setInterval(refresh, 30000);
    return () => { alive.current = false; currentGeneration.current++; clearInterval(timer); };
  }, [tenant]);
  useEffect(() => {
    if (!display) return;
    const remaining = display.expiresAt * 1000 - Date.now();
    if (remaining <= 0 || remaining > 300000) { setDisplay(null); return; }
    const timer = setTimeout(() => setDisplay(null), remaining);
    return () => clearTimeout(timer);
  }, [display]);
  useEffect(() => {
    if (!display || !heading.current || !consented) return;
    const identity = `${display.cohort}:${display.variant}`;
    const action = ids.current.get(identity) ?? { exposure: crypto.randomUUID(), conversion: crypto.randomUUID() };
    ids.current.set(identity, action);
    let sent = false, visible = false, cancelled = false;
    const attempt = () => {
      if (sent || cancelled || !visible || document.visibilityState !== "visible") return;
      sent = true;
      void serialized(async () => {
        if (cancelled || !alive.current || Date.now() >= display.expiresAt * 1000) return;
        try {
          await request({ action: "exposure", tenant: display.tenant, display: display.display, eventId: action.exposure });
          if (authenticated && dashboard && !cancelled && alive.current) await request({ action: "conversion", tenant: display.tenant, display: display.display, eventId: action.conversion });
        } catch { /* The durable server queue retries with the same action ID. */ }
      });
    };
    const observer = new IntersectionObserver(entries => { visible = experimentHeadingVisible(entries); attempt(); }, { threshold: 0.5 });
    observer.observe(heading.current); document.addEventListener("visibilitychange", attempt);
    return () => { cancelled = true; observer.disconnect(); document.removeEventListener("visibilitychange", attempt); };
  }, [display, consented, authenticated, dashboard]);
  async function consent() {
    generation.current++; setDisplay(null); setBusy(true); setMessage("");
    const allowed = !consented;
    await serialized(async () => {
      try {
        const value = await request({ action: "consent", tenant, allowed });
        if (!alive.current) return;
        setConsented(value.consented === true);
        if (allowed && value.consented) { const next = await request({ action: "evaluate", tenant }); if (alive.current) setDisplay(next.display ? next : null); }
      } catch { if (alive.current) setMessage("Could not update page preferences. Please try again."); }
      finally { if (alive.current) setBusy(false); }
    });
  }
  return <div className="space-y-2">
    <h1 ref={heading} className="text-3xl font-semibold tracking-tight">{display?.variant === "welcome" ? "Welcome to your workspace" : controlHeading}</h1>
    {(enabled || consented) && <button type="button" disabled={busy} onClick={() => void consent()} className="text-xs underline text-muted-foreground">
      {consented ? "Turn off page experiments and delete pending events" : "Allow page experiments and product analytics"}
    </button>}
    {message && <p role="status">{message}</p>}
  </div>;
}
