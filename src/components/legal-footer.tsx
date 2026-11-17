import Link from "next/link";

export function LegalFooter() {
  return <footer className="border-t px-6 py-4 text-sm">
    <nav aria-label="Legal" className="flex flex-wrap gap-x-6 gap-y-2">
      <a href="https://hyperme.sh/privacy">Privacy</a>
      <a href="https://hyperme.sh/terms">Terms</a>
      <Link href="/privacy-requests">Privacy requests</Link>
      <Link href="/dashboard/hypermesh/feedback">Send feedback</Link>
    </nav>
    <p className="mt-2">Operated by Fyber Labs TN LLC. Hypermesh is for adults 18 and older.</p>
  </footer>;
}
