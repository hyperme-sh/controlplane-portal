import Link from "next/link";

export default function SignedOutPage() {
  return <main className="mx-auto max-w-lg space-y-4 p-8">
    <h1 className="text-2xl font-semibold">You’re signed out</h1>
    <Link href="/login">Sign in with another account</Link>
  </main>;
}
