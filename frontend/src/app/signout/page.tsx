"use client";
import { useEffect, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import Link from "next/link";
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
      setState("done");
    }).catch(() => setState("failed"));
  }, [client, setTenantId]);
  return <main className="mx-auto max-w-lg space-y-4 p-8">
    <h1 className="text-2xl font-semibold">{state === "done" ? "You’re signed out" : "Signing out"}</h1>
    {state === "pending" && <p role="status">Ending your portal session…</p>}
    {state === "failed" && <p role="alert">Sign-out could not complete. Reload this page to try again.</p>}
    {state === "done" && <Link href="/login">Sign in</Link>}
  </main>;
}
