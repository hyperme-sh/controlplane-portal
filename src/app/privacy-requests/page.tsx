import Link from "next/link";

export const metadata = { title: "Privacy requests" };

export default function PrivacyRequestsPage() {
  return <main className="mx-auto max-w-3xl space-y-6 px-6 py-10">
    <h1>Privacy requests</h1>
    <p>You can request access to your personal information, a portable copy, correction or deletion from Fyber Labs TN LLC. You do not need to create an account to make a request.</p>
    <section className="space-y-3">
      <h2>Contact us by email or mail</h2>
      <p>Email <a href="mailto:legal@hyperme.sh">legal@hyperme.sh</a> from the email on your account, or write to:</p>
      <address className="not-italic">Fyber Labs TN LLC<br />Attn: Privacy Requests<br />116 Agnes Rd, Ste 200<br />Knoxville, TN 37919</address>
      <p>Tell us which request you want to make. Do not send passwords, private keys or seed phrases.</p>
    </section>
    <section className="space-y-3">
      <h2>Verification and response</h2>
      <p>For access, correction and deletion, we verify your identity using existing account information. Sale or sharing opt-outs do not require identity verification.</p>
      <p>For California requests to know, correct or delete, we acknowledge your request within 10 business days.</p>
      <p>We respond within 45 days. If we need more time, we may extend once by up to 45 days and tell you why. Some information may be retained where the law requires it, such as tax records. Requests by mail receive the same verification, timing and appeal process as email.</p>
      <p>If we deny your request, you may appeal by replying to our decision. Virginia residents may also email with “Privacy appeal” in the subject or write to the address above, including the request date and why they disagree. We decide Virginia appeals within 60 days and explain the outcome in writing. See the <a href="https://hyperme.sh/privacy">Privacy Policy</a> for full rights and the Virginia Attorney General complaint link.</p>
    </section>
    <section className="space-y-3">
      <h2>Account controls</h2>
      <p>Signed-in users can manage their profile and sign-in security in <Link href="/dashboard/hypermesh/account">Your account</Link>. You can use the request methods above for a portable copy or deletion even when in-app account closure is unavailable.</p>
    </section>
    <section className="space-y-3">
      <h2>Privacy signals</h2>
      <p>We honor Global Privacy Control as an opt-out of sale or sharing. We do not currently sell or share personal information for cross-context behavioral advertising. Do Not Track does not change our practices because we do not use advertising tracking. See the <a href="https://hyperme.sh/privacy">Privacy Policy</a> for details, including account, usage, billing and security data and essential sign-in cookies.</p>
    </section>
  </main>;
}
