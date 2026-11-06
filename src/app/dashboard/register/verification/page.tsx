"use client";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useEffect, useRef, useState } from "react";
import { useTenant } from "@/lib/tenant-context";
import { useTenantSession } from "@/components/tenant-session-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { verificationRequest, type VerificationChallenge, type VerificationStatus } from "@/lib/verification";

export default function VerificationPage() {
  const { data: session } = useSession();
  const { tenantId } = useTenant();
  const { accessToken } = useTenantSession();
  const [status, setStatus] = useState<VerificationStatus>();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<VerificationChallenge>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const requestKey = useRef<string | undefined>(undefined);
  useEffect(() => {
    generation.current++;
    setStatus(undefined); setPhone(""); setCode(""); setChallenge(undefined); setError(""); setBusy(false);
    requestKey.current = undefined;
    return () => { generation.current++; };
  }, [tenantId, accessToken, session?.accessToken]);

  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => {
      setStatus(undefined);
      setError("Verification status expired. Check again to continue.");
    }, Math.max(0, status.expires_at * 1000 - Date.now()));
    return () => clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    if (!challenge) return;
    const timer = setTimeout(() => {
      setChallenge(undefined); setCode("");
      setError("This code expired. Check verification status to request a new code.");
    }, Math.max(0, challenge.expires_at * 1000 - Date.now()));
    return () => clearTimeout(timer);
  }, [challenge]);

  async function run(action: "refresh" | "send" | "complete") {
    const current = generation.current;
    setBusy(true); setError("");
    if (action !== "send") setStatus(undefined);
    try {
      if (action === "send") {
        requestKey.current ??= crypto.randomUUID();
        const result = await verificationRequest<VerificationChallenge>(session?.accessToken, "challenges", {phone}, requestKey.current);
        if (current !== generation.current) return;
        setChallenge(result); setCode(""); requestKey.current = undefined;
      } else {
        if (action === "complete") {
          if (!challenge || challenge.expires_at * 1000 <= Date.now()) {
            setChallenge(undefined); setCode("");
            throw new Error("This code expired. Check verification status to request a new code.");
          }
          await verificationRequest(session?.accessToken, `challenges/${challenge.challenge_id}/complete`, {code});
          if (current !== generation.current) return;
          setChallenge(undefined); setCode("");
        }
        const result = await verificationRequest<VerificationStatus>(session?.accessToken, "onboarding/assess", {});
        if (current !== generation.current) return;
        setStatus(result); setCode("");
        if (result.phone_status === "verified") setChallenge(undefined);
      }
    } catch (err) {
      if (current === generation.current) setError(err instanceof Error ? err.message : "Verification unavailable.");
    } finally { if (current === generation.current) setBusy(false); }
  }
  return <div className="mx-auto max-w-lg space-y-6">
    <h1 className="text-xl font-semibold">Verify your contact details</h1>
    <p>Verify your email and phone to complete account onboarding. Payout setup has its own verification requirements.</p>
    <Button disabled={busy} onClick={() => void run("refresh")}>Check verification status</Button>
    {status && <div aria-live="polite" className="space-y-2">
      <p>Email: {status.email_status === "verified" ? "Verified" : "Verify your email with your sign-in provider, then sign in again."}</p>
      <p>Phone: {status.phone_status === "verified" ? "Verified" : "Verification required"}</p>
      {status.decision === "review" && <p>Your account needs review. You can return here to check its status.</p>}
      {status.decision === "deny" && <p>Onboarding could not be approved. Contact support.</p>}
      {status.decision === "unavailable" && <p>Verification is not complete. Complete the available steps and check again.</p>}
      {status.decision === "allow" && <p>Contact checks are complete. <Link href="/dashboard/hypermesh/enroll">Continue to Hypermesh</Link></p>}
    </div>}
    {status?.phone_available && status.phone_status !== "verified" && <form className="space-y-3" onSubmit={e => { e.preventDefault(); void run("send"); }}>
      <Label htmlFor="verification-phone">Phone number with country code</Label>
      <Input id="verification-phone" type="tel" autoComplete="tel" value={phone} onChange={e => {setPhone(e.target.value); requestKey.current = undefined; setChallenge(undefined);}} placeholder="+12025550123" required disabled={busy}/>
      <Button disabled={busy} type="submit">{challenge ? "Send a new code" : "Send code"}</Button>
    </form>}
    {status && !status.phone_available && status.phone_status !== "verified" && <p>Phone verification is currently unavailable.</p>}
    {challenge && <form className="space-y-3" onSubmit={e => {e.preventDefault(); void run("complete");}}>
      <Label htmlFor="verification-code">Six-digit code</Label>
      <Input id="verification-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value)} required disabled={busy}/>
      <Button disabled={busy} type="submit">Verify phone</Button>
    </form>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
  </div>;
}
