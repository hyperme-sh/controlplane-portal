export const metadata = { title: "Signed out" };

import Link from "next/link";
import { PortalPublicFrame } from "@/components/portal-public-frame";

export default async function SignedOutPage({ searchParams }: {
  searchParams: Promise<{ provider?: string }>;
}) {
  const providerUnavailable = (await searchParams).provider === "unavailable";
  return (
    <PortalPublicFrame>
      <h1>You’re signed out</h1>
      {providerUnavailable && (
        <p>Your portal session has ended. Your identity-provider session may still be active. <a href="/signout/keycloak">Try ending that session</a>.</p>
      )}
      <Link className="portal-sign-in" href="/login">Sign in with another account</Link>
    </PortalPublicFrame>
  );
}
