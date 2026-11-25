import Link from "next/link";
import { SupportCases } from "@/components/support-cases";

export default function HelpPage() {
  return <div className="mx-auto max-w-4xl space-y-6">
    <header className="space-y-2">
      <h1 className="text-2xl font-semibold">Help</h1>
      <p>Ask for help with your account, a rental, or a host. Your case stays in your workspace support queue.</p>
      <Link href="/dashboard/hypermesh/feedback" className="underline underline-offset-4">
        Report a product bug or request a feature
      </Link>
    </header>
    <SupportCases />
  </div>;
}
