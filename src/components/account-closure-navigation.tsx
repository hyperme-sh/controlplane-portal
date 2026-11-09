"use client";
import { publicSetting } from "@/lib/public-runtime-config";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { closureOperatorVisible } from "@/lib/account-closure";

export function AccountClosureNavigation() {
  return publicSetting("NEXT_PUBLIC_ACCOUNT_CLOSURE_ENABLED") === "true" ? <EnabledNavigation /> : null;
}
function EnabledNavigation() {
  const { data: session, status } = useSession();
  if (status !== "authenticated" || !session?.accountSubject || session.authError === "SignInRequired" || !closureOperatorVisible(session?.accessToken)) return null;
  return <nav aria-label="Account administration" className="border-t border-border pt-4">
    <Link href="/operator/account-closures">Account closures</Link>
  </nav>;
}
