"use client";
import { publicSetting } from "@/lib/public-runtime-config";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ClosureActionError, closureMessage, closureOperatorVisible, closureRequest, closureStatus,
  type ClosureStatus } from "@/lib/account-closure";

export function AccountClosures() {
  return publicSetting("NEXT_PUBLIC_ACCOUNT_CLOSURE_ENABLED") === "true" ? <EnabledClosures /> :
    <main className="p-6"><h1>Account closures</h1><p>This service is not available yet.</p></main>;
}

function EnabledClosures() {
  const { data: session, status } = useSession();
  if (status === "loading") return <p role="status">Checking account access…</p>;
  if (status !== "authenticated" || !session?.accountSubject || !session.accessToken
      || session.authError === "SignInRequired" || !closureOperatorVisible(session.accessToken)) {
    return <main className="p-6"><h1>Account closures</h1>
      <p role="alert">Explicit account-closure operator access is required.</p>
      <Link href="/dashboard">Return to dashboard</Link></main>;
  }
  return <OperatorForm key={session.accountSubject} token={session.accessToken} operatorSubject={session.accountSubject} />;
}

const stateLabels = { closing: "Closing account", closed: "Closed; deletion scheduled",
  deleting: "Deleting account data", deleted: "Personal data deleted" };
const date = (value: string | null) => value ? new Date(value).toLocaleString() : "Pending";

function OperatorForm({ token, operatorSubject }: { token: string; operatorSubject: string }) {
  const [subject, setSubject] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [reference, setReference] = useState("");
  const [record, setRecord] = useState<ClosureStatus | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const current = useRef(subject);
  const alive = useRef(true);
  useLayoutEffect(() => { current.current = subject; }, [subject]);
  useLayoutEffect(() => { alive.current = true; return () => {
    alive.current = false; controller.current?.abort();
  }; }, []);

  function select(value: string) {
    controller.current?.abort();
    current.current = value;
    setSubject(value); setConfirmation(""); setReference(""); setRecord(null); setLoaded(null); setError(null); setBusy(false);
  }

  async function run(kind: "status" | "close" | "hold" | "release") {
    if (busy || !subject.trim() || subject.length > 512) return;
    if (kind !== "status" && loaded !== subject) return;
    if (kind === "close" && (record || confirmation !== subject || subject === operatorSubject)) return;
    if ((kind === "hold" || kind === "release") && (!record || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(reference))) return;
    const target = subject;
    const request = new AbortController();
    controller.current?.abort(); controller.current = request;
    setBusy(true); setError(null);
    try {
      let path = "/api/v1/operator/account-closures";
      let body: object | undefined;
      if (kind === "status") path += "?" + new URLSearchParams({ subject: target }).toString();
      else if (kind === "close") body = { subject: target, confirmation: "CLOSE MY ACCOUNT" };
      else { path += "/hold"; body = { subject: target, hold: kind === "hold", reference }; }
      const response = await closureRequest(token, path, request.signal, body);
      if (!alive.current || request.signal.aborted || current.current !== target) return;
      if (kind === "status" && response.status === 404) {
        setRecord(null); setLoaded(target); return;
      }
      if (response.status !== (kind === "close" ? 202 : 200)) throw new ClosureActionError(closureMessage(response.status));
      const value = closureStatus(await response.json(), target);
      if (!alive.current || request.signal.aborted || current.current !== target) return;
      setRecord(value); setLoaded(target); setConfirmation(""); setReference("");
    } catch (failure) {
      if (alive.current && !request.signal.aborted && current.current === target) {
        setError(failure instanceof ClosureActionError ? failure.message : closureMessage(500));
      }
    } finally { if (alive.current && current.current === target && !request.signal.aborted) setBusy(false); }
  }

  return <main className="mx-auto max-w-3xl space-y-5 p-6">
    <h1 className="text-xl font-semibold">Account closures</h1>
    <p>Manage an exact account across all networks. Email addresses and network roles do not identify a closure target.</p>
    <Label htmlFor="closure-subject">Native account subject</Label>
    <Input id="closure-subject" value={subject} disabled={busy} maxLength={512} autoComplete="off"
      onChange={event => select(event.target.value)} />
    <Button disabled={busy || !subject.trim()} onClick={() => void run("status")}>Check closure status</Button>
    {loaded === subject && !record && subject === operatorSubject && <p>
      <Link href="/dashboard/hypermesh/account">Close your own account from account settings</Link> to finish signing out safely.
    </p>}
    {loaded === subject && !record && subject !== operatorSubject && <section className="space-y-3">
      <p>No closure has been recorded for this account. Verify the native account subject before proceeding.</p>
      <Label htmlFor="closure-target-confirmation">Type the same account subject again to confirm closure</Label>
      <Input id="closure-target-confirmation" value={confirmation} disabled={busy} autoComplete="off"
        onChange={event => setConfirmation(event.target.value)} />
      <Button variant="destructive" disabled={busy || confirmation !== subject}
        onClick={() => void run("close")}>Close selected account</Button>
    </section>}
    {loaded === subject && record && <section className="space-y-3" aria-label="Account closure status">
      <h2 className="font-semibold">{stateLabels[record.state]}</h2>
      <dl className="space-y-2">
        <dt>Requested</dt><dd>{date(record.requested_at)}</dd>
        <dt>Requested through</dt><dd>{record.source === "operator" ? "Operator" : "Self service"}</dd>
        <dt>Sign-in disabled</dt><dd>{date(record.closed_at)}</dd>
        <dt>Profile data deleted</dt><dd>{date(record.profile_deleted_at)}</dd>
        <dt>Financial records deleted</dt><dd>{date(record.financial_deleted_at)}</dd>
        <dt>Financial preservation hold</dt><dd>{record.financial_hold ? "Active" : "None"}</dd>
      </dl>
      <p>Financial records are retained for seven years after final financial activity. Holds and pending obligations can extend this period.</p>
      <Label htmlFor="closure-hold-reference">Preservation reference</Label>
      <Input id="closure-hold-reference" value={reference} disabled={busy} maxLength={128} autoComplete="off"
        onChange={event => setReference(event.target.value)} />
      <p>A matching current reference is required to release a hold. Holds remain until explicitly released.</p>
      <Button disabled={busy || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(reference)}
        onClick={() => void run(record.financial_hold ? "release" : "hold")}>{record.financial_hold ? "Release preservation hold" : "Apply preservation hold"}</Button>
    </section>}
    {busy && <p role="status">Updating closure status…</p>}
    {error && <p role="alert">{error}</p>}
  </main>;
}
