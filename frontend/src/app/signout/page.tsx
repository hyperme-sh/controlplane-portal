"use client";
import { useEffect, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { useTenant } from "@/lib/tenant-context";

export default function SignOutPage() {
  const started = useRef(false);
  const [state, setState] = useState("pending");
  const client = useQueryClient();
  const { setTenantId } = useTenant();
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void signOut({ redirect: false }).then(() => {
      setTenantId(null);
      client.clear();
      window.location.assign("/signout/keycloak");
    }).catch(() => setState("failed"));
  }, [client, setTenantId]);
  return <main className="mx-auto max-w-lg space-y-4 p-8">
    <h1 className="text-2xl font-semibold">Signing out</h1>
    {state === "pending" && <p role="status">Ending your portal and Keycloak sessions…</p>}
    {state === "failed" && <p role="alert">Sign-out could not complete. Reload this page to try again.</p>}
  </main>;
}
