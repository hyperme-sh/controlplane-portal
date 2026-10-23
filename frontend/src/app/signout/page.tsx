"use client";
import { useEffect, useRef, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { connectAccessRequest, connectScope } from "@/lib/connect-access";
import { useTenant } from "@/lib/tenant-context";

export default function SignOutPage() {
  const started = useRef(false);
  const [state, setState] = useState("pending");
  const client = useQueryClient();
  const { tenantId, setTenantId } = useTenant();
  const { data: session, status: sessionStatus } = useSession();
  useEffect(() => {
    if (sessionStatus === "loading" || started.current) return;
    started.current = true;
    void (async () => {
      try {
        await connectAccessRequest(connectScope(tenantId, session?.accessToken), "access-session/end");
      } catch {
        // Non-hosts and disabled/unavailable embedded access still sign out.
        // Native grants keep their expiry fences; never claim token revocation.
      }
      await signOut({ redirect: false });
    })().then(() => {
      setTenantId(null);
      client.clear();
      window.location.assign("/signout/keycloak");
    }).catch(() => setState("failed"));
  }, [client, setTenantId, tenantId, session?.accessToken, sessionStatus]);
  return <main className="mx-auto max-w-lg space-y-4 p-8">
    <h1 className="text-2xl font-semibold">Signing out</h1>
    {state === "pending" && <p role="status">Ending your portal and Keycloak sessions…</p>}
    {state === "failed" && <p role="alert">Sign-out could not complete. Reload this page to try again.</p>}
  </main>;
}
