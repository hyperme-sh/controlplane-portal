export const metadata = { title: "Signed out" };

import Link from "next/link";
import { publicSetting } from "@/lib/public-runtime-config";

export default async function SignedOutPage({ searchParams }: {
  searchParams: Promise<{ provider?: string }>;
}) {
  const providerUnavailable = (await searchParams).provider === "unavailable";
  const brand = publicSetting("NEXT_PUBLIC_PORTAL_BRAND") || "Hypermesh";
  return (
    <div className="portal-exit">
      <header><Link href="/" className="portal-wordmark">{brand}</Link></header>
      <main>
        <h1>You’re signed out</h1>
        {providerUnavailable && (
          <p>Your portal session has ended. Your identity-provider session may still be active. <a href="/signout/keycloak">Try ending that session</a>.</p>
        )}
        <Link className="portal-sign-in" href="/login">Sign in with another account</Link>
      </main>
      <footer>
        <a href="https://fyberlabs.com">Fyber Labs</a>
        <a href="mailto:contact@fyberlabs.com">Contact</a>
      </footer>
    </div>
  );
}
