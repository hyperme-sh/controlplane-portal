import Link from "next/link";

export default async function SignedOutPage({ searchParams }: {
  searchParams: Promise<{ provider?: string }>;
}) {
  const providerUnavailable = (await searchParams).provider === "unavailable";
  return <main className="mx-auto max-w-lg space-y-4 p-8">
    <h1 className="text-2xl font-semibold">You’re signed out</h1>
    {providerUnavailable && <p>Your portal session has ended. Your identity-provider session may still be active. <a href="/signout/keycloak">Try ending that session</a>.</p>}
    <Link href="/login">Sign in with another account</Link>
  </main>;
}
