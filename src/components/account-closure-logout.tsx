"use client";

import { publicSetting } from "@/lib/public-runtime-config";
import { useQueryClient } from "@tanstack/react-query";
import { signOut, useSession } from "next-auth/react";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ClosureActionError, closureMessage, closureRequest, closureStatus } from "@/lib/account-closure";
import { setGatewayAuthSnapshot } from "@/lib/edge-openapi";
import { retirePortalAccount } from "@/lib/portal-account-retirement";
import { useTenant } from "@/lib/tenant-context";

type Operation = { subject: string; controller: AbortController; accepted: boolean; running: boolean };
type Screen = { subject: string; stage: "request" | "logout"; busy: boolean; error?: string };
type Action = { blocking: boolean; close: (subject: string, confirmation: string) => void; busy: boolean; error: { subject: string; message: string } | null };
const Context = createContext<Action | null>(null);
export function useAccountClosureSuspended(): boolean { return useContext(Context)?.blocking ?? false; }
export function useAccountClosureAction(): Action {
  const action = useContext(Context);
  if (!action) throw new Error("Account closure requires the application logout owner");
  return action;
}

/** Own both request and logout above SessionRecovery and account-page gates.
 * Their expected unmount cannot cancel an accepted closure or trigger sign-in. */
export function AccountClosureLogout({ children }: { children: ReactNode }) {
  const auth = useSession();
  const queryClient = useQueryClient();
  const { setTenantId } = useTenant();
  const latest = useRef(auth);
  const active = useRef<Operation | null>(null);
  const alive = useRef(true);
  const [screen, setScreen] = useState<Screen | null>(null);
  const [error, setError] = useState<Action["error"]>(null);
  const subject = auth.data?.accountSubject;
  function differentAccount(target: string) {
    const current = latest.current;
    return Boolean(current.data?.accountSubject && current.data.accountSubject !== target)
      || (current.status === "authenticated" && current.data?.accountSubject !== target);
  }
  function current(operation: Operation) {
    return alive.current && active.current === operation && !operation.controller.signal.aborted
      && !differentAccount(operation.subject);
  }
  useLayoutEffect(() => {
    latest.current = auth;
    const operation = active.current;
    if (operation && differentAccount(operation.subject)) {
      operation.controller.abort(); active.current = null; setScreen(null); setError(null);
    }
  }, [auth, subject]);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; active.current?.controller.abort(); };
  }, []);

  async function logout(operation: Operation) {
    if (!current(operation) || operation.running) return;
    operation.running = true;
    setScreen({ subject: operation.subject, stage: "logout", busy: true });
    try {
      await queryClient.cancelQueries();
      if (!current(operation)) return;
      queryClient.clear(); setTenantId(null);
      setGatewayAuthSnapshot({ mode: "oidc", accessToken: null, apiKey: null, tenantId: null, tokenKind: "none" });
      await signOut({ redirect: false });
      // SessionRecovery and the account page are already absent. This owner
      // remains mounted when Auth.js broadcasts the expected missing session.
      if (current(operation)) window.location.assign("/signout/keycloak");
    } catch {
      if (current(operation)) setScreen({ subject: operation.subject, stage: "logout", busy: false,
        error: "Closure was accepted. Finish signing out to clear this browser’s session." });
    } finally { operation.running = false; }
  }

  async function close(target: string, confirmation: string) {
    if (publicSetting("NEXT_PUBLIC_ACCOUNT_CLOSURE_ENABLED") !== "true" || active.current
        || confirmation !== "CLOSE MY ACCOUNT") return;
    const source = latest.current;
    if (source.status !== "authenticated" || source.data?.accountSubject !== target
        || !source.data.accessToken || source.data.authError === "SignInRequired") return;
    const operation: Operation = { subject: target, controller: new AbortController(), accepted: false, running: true };
    active.current = operation; setError(null); setScreen({ subject: target, stage: "request", busy: true });
    try {
      const response = await closureRequest(source.data.accessToken, "/api/v1/me/account-closure",
        operation.controller.signal, { confirmation: "CLOSE MY ACCOUNT" });
      if (!current(operation)) return;
      if (response.status !== 202) throw new ClosureActionError(closureMessage(response.status));
      closureStatus(await response.json(), target);
      if (!current(operation)) return;
      operation.accepted = true; operation.running = false;
      retirePortalAccount(target);
      setGatewayAuthSnapshot({ mode: "oidc", accessToken: null, apiKey: null, tenantId: null, tokenKind: "none" });
      await logout(operation);
    } catch (failure) {
      if (current(operation) && !operation.accepted) {
        active.current = null; setScreen(null);
        setError({ subject: target, message: failure instanceof ClosureActionError ? failure.message : closureMessage(500) });
      }
    } finally { operation.running = false; }
  }

  const applies = screen && !differentAccount(screen.subject);
  return <Context.Provider value={{ blocking: Boolean(applies), close: (target, confirmation) => { void close(target, confirmation); }, busy: Boolean(screen?.busy), error }}>
    {(!applies || screen?.stage === "request") && (publicSetting("NEXT_PUBLIC_ACCOUNT_CLOSURE_ENABLED") === "true"
      ? <div hidden={Boolean(applies)} style={{ display: applies ? "none" : "contents" }}>{children}</div>
      : children)}
    {applies && <main className="mx-auto max-w-lg space-y-4 p-8">
      <h1 className="text-2xl font-semibold">{screen.stage === "request" ? "Closing account" : "Signing out"}</h1>
      <p role="status">{screen.stage === "request" ? "Submitting your account closure…" : "Account closure accepted. Signing out…"}</p>
      {screen.error && <><p role="alert">{screen.error}</p>
        <Button disabled={screen.busy} onClick={() => { const operation = active.current; if (operation?.accepted) void logout(operation); }}>Finish signing out</Button></>}
    </main>}
  </Context.Provider>;
}
