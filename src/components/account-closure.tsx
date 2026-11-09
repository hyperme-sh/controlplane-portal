"use client";
import { publicSetting } from "@/lib/public-runtime-config";

import { useSession } from "next-auth/react";
import { useState } from "react";
import { useAccountClosureAction } from "@/components/account-closure-logout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function AccountClosure() {
  return publicSetting("NEXT_PUBLIC_ACCOUNT_CLOSURE_ENABLED") === "true" ? <EnabledClosure /> : null;
}
function EnabledClosure() {
  const { data: session, status } = useSession();
  const subject = session?.accountSubject;
  if (status !== "authenticated" || !subject || !session.accessToken || session.authError === "SignInRequired") {
    return <section><h2>Close account</h2><p>Reconnect your account to manage account closure.</p></section>;
  }
  return <ClosureForm key={subject} subject={subject} />;
}
function ClosureForm({ subject }: { subject: string }) {
  const [confirmation, setConfirmation] = useState("");
  const action = useAccountClosureAction();
  return <section className="space-y-3 rounded-xl border border-border p-5" aria-labelledby="close-account-heading">
    <h2 id="close-account-heading" className="font-semibold">Close account</h2>
    <p>This closes your account across all networks. Sign-in and account access stop; running leases finish normally.</p>
    <p>Profile data, saved history and uploaded models are scheduled for deletion within 90 days. Payment, order and tax records are kept for seven years after their final financial activity. Preservation holds and pending obligations can extend financial retention.</p>
    <Label htmlFor="close-account-confirmation">Type CLOSE MY ACCOUNT to confirm</Label>
    <Input id="close-account-confirmation" value={confirmation} disabled={action.busy} autoComplete="off"
      onChange={event => setConfirmation(event.target.value)} />
    <Button variant="destructive" disabled={action.busy || confirmation !== "CLOSE MY ACCOUNT"}
      onClick={() => action.close(subject, confirmation)}>Close my account</Button>
    {action.error?.subject === subject && <p role="alert">{action.error.message}</p>}
  </section>;
}
