"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { portalSupportList, supportDetail, type SupportCase, type SupportCaseSummary, type SupportRequest } from "@/lib/support-contract";
import { useTenant } from "@/lib/tenant-context";

type View = SupportRequest["view"];
type Unscoped<T> = T extends SupportRequest ? Omit<T, "tenant_id" | "view"> : never;
type Operation = Unscoped<SupportRequest>;
type Mutation = Extract<Operation, { request_id: string }>;

const deliveryDisplay: Record<SupportCase["delivery_status"], string> = {
  not_requested: "No email requested",
  queued: "Email queued",
  sent: "Email sent",
  failed: "Email failed",
  unknown: "Email delivery unconfirmed",
};
const fieldClass = "mt-1 block w-full rounded-md border border-input bg-background p-2";

class SupportError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function supportFetch(operation: Operation, tenantId: string, view: View, signal: AbortSignal) {
  const response = await fetch("/api/support", {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...operation, tenant_id: tenantId, view }),
    signal,
  });
  if (!response.ok) {
    const result: { error?: unknown } | null = await response.json().catch(() => null);
    const message = typeof result?.error === "string" && result.error.length <= 220 ?
      result.error : "Support is temporarily unavailable.";
    throw new SupportError(response.status, message);
  }
  return response.json();
}

export function SupportCases() {
  const { data: session, status } = useSession();
  const { tenantId } = useTenant();
  if (status === "loading") return <p role="status">Loading your support workspace…</p>;
  if (status !== "authenticated" || !session?.accountSubject || !session.accessToken || session.authError)
    return <p>Sign in to view or open a private support case.</p>;
  if (!tenantId) return <p>Choose a workspace to use Support.</p>;
  return <SupportViews
    key={JSON.stringify([session.accountSubject, tenantId.toLowerCase()])}
    tenantId={tenantId.toLowerCase()}
    subject={session.accountSubject}
  />;
}

function SupportViews({ tenantId, subject }: { tenantId: string; subject: string }) {
  const [view, setView] = useState<View>("customer");
  const [canManage, setCanManage] = useState(false);
  const [processingWrite, setProcessingWrite] = useState(false);
  return <>
    {(canManage || view === "operator") && <nav aria-label="Support view" className="flex flex-wrap gap-2">
      <Button variant={view === "customer" ? "default" : "outline"} aria-pressed={view === "customer"} disabled={processingWrite} onClick={() => setView("customer")}>
        My cases
      </Button>
      <Button variant={view === "operator" ? "default" : "outline"} aria-pressed={view === "operator"} disabled={processingWrite} onClick={() => setView("operator")}>
        Operator queue
      </Button>
    </nav>}
    <SupportQueue key={view} tenantId={tenantId} subject={subject} view={view} updateManagement={setCanManage}
      updateWriteState={setProcessingWrite} />
  </>;
}

function SupportQueue({ tenantId, subject, view, updateManagement, updateWriteState }: {
  tenantId: string;
  subject: string;
  view: View;
  updateManagement: (available: boolean) => void;
  updateWriteState: (processing: boolean) => void;
}) {
  const current = useRef<AbortController | null>(null);
  const [cases, setCases] = useState<SupportCaseSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<SupportCase | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<Mutation | null>(null);
  const [caseSubject, setCaseSubject] = useState("");
  const [caseBody, setCaseBody] = useState("");
  const [emailUpdates, setEmailUpdates] = useState(false);
  const [replyBody, setReplyBody] = useState("");
  const isOperator = view === "operator";

  const run = useCallback(async (operation: Operation) => {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    if ("request_id" in operation) updateWriteState(true);
    setBusy(true);
    setError("");
    try {
      const result = await supportFetch(operation, tenantId, view, controller.signal);
      if (controller.signal.aborted) return;
      if (operation.operation === "list") {
        const page = portalSupportList.parse(result);
        updateManagement(page.can_manage);
        setCases(previous => operation.cursor ?
          [...previous, ...page.cases.filter(item => !previous.some(existing => existing.id === item.id))] : page.cases);
        setCursor(page.next_cursor);
        setLoaded(true);
      } else {
        const detail = supportDetail.parse(result).case;
        if (operation.operation === "read" && operation.before) {
          setSelected(previous => {
            if (previous?.id !== detail.id) return previous;
            const visible = new Set(previous.messages.map(message => message.id));
            const earlier = detail.messages.filter(message => !visible.has(message.id));
            return { ...detail, messages: [...earlier, ...previous.messages] };
          });
        } else {
          setSelected(detail);
        }
        if ("request_id" in operation) {
          setPending(null);
          updateWriteState(false);
          setCases(previous => [detail, ...previous.filter(item => item.id !== detail.id)]);
          if (operation.operation === "create") {
            setCaseSubject("");
            setCaseBody("");
            setEmailUpdates(false);
          }
          if (operation.operation === "reply") setReplyBody("");
        }
      }
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure instanceof SupportError && [401, 403].includes(failure.status)) {
        setCases([]);
        setSelected(null);
        setCursor(null);
        setLoaded(false);
        setCaseSubject("");
        setCaseBody("");
        setReplyBody("");
        setEmailUpdates(false);
        updateManagement(false);
      }
      if ("request_id" in operation && !(failure instanceof SupportError && failure.status < 500 && failure.status !== 429)) {
        setPending(operation);
        setError("The update was not confirmed. Retry the same update to avoid sending it twice.");
      } else {
        setPending(null);
        if ("request_id" in operation) updateWriteState(false);
        setError(failure instanceof SupportError ? failure.message : "Support is temporarily unavailable.");
      }
    } finally {
      if (current.current === controller) {
        current.current = null;
        setBusy(false);
      }
    }
  }, [tenantId, updateManagement, updateWriteState, view]);

  useEffect(() => {
    void run({ operation: "list" });
    return () => {
      current.current?.abort();
      current.current = null;
    };
  }, [run]);

  const locked = busy || pending !== null;
  function openCase(event: FormEvent) {
    event.preventDefault();
    if (locked) return;
    void run({
      operation: "create", request_id: crypto.randomUUID(),
      subject: caseSubject, body: caseBody, email_updates: emailUpdates,
    });
  }
  function sendReply(event: FormEvent) {
    event.preventDefault();
    if (locked || !selected) return;
    void run({ operation: "reply", request_id: crypto.randomUUID(), id: selected.id, body: replyBody });
  }
  function caseAction(id: string, action: "assign" | "resolve" | "reopen") {
    if (locked) return;
    void run({ operation: "action", request_id: crypto.randomUUID(), id, action });
  }
  function selectCase(id: string) {
    if (locked || current.current) return;
    setSelected(null);
    setReplyBody("");
    void run({ operation: "read", id });
  }

  return <section className="space-y-5" aria-label={isOperator ? "Workspace support queue" : "Private support cases"}>
    <div className="flex flex-wrap items-center gap-3">
      <h2 className="text-xl font-semibold">{isOperator ? "Workspace support queue" : "My support cases"}</h2>
      <Button type="button" variant="outline" disabled={locked} onClick={() => {
        setSelected(null);
        setReplyBody("");
        void run({ operation: "list" });
      }}>Refresh cases</Button>
    </div>
    {busy && <p role="status">Loading support…</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {pending && <Button type="button" variant="outline" disabled={busy} onClick={() => void run(pending)}>Retry same update</Button>}
    {!isOperator && loaded && <details className="rounded-md border p-4">
      <summary className="cursor-pointer font-medium">Open a support case</summary>
      <form className="mt-4 space-y-3" onSubmit={openCase}>
        <label className="block">Subject
          <input className={fieldClass} value={caseSubject} maxLength={160} required disabled={locked}
            onChange={event => setCaseSubject(event.target.value)} />
        </label>
        <label className="block">What can we help with?
          <textarea className={fieldClass + " min-h-24"} value={caseBody} maxLength={4_000} required disabled={locked}
            onChange={event => setCaseBody(event.target.value)} />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={emailUpdates} disabled={locked}
            onChange={event => setEmailUpdates(event.target.checked)} />
          Send updates to my verified sign-in email
        </label>
        <Button type="submit" disabled={locked}>Open case</Button>
      </form>
    </details>}
    {loaded && cases.length === 0 && <p className="text-muted-foreground">There are no support cases in this view.</p>}
    {cases.length > 0 && <ul className="divide-y rounded-md border">
      {cases.map(item => <li key={item.id}>
        <button type="button" disabled={locked} aria-pressed={selected?.id === item.id}
          className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted aria-pressed:bg-muted"
          onClick={() => selectCase(item.id)}>
          <span className="break-words font-medium">{item.subject}</span>
          <span className="text-sm text-muted-foreground">
            {item.status === "open" ? "Open" : "Resolved"}
            {isOperator && (item.assignee_subject ? " · Assigned" : " · Unassigned")}
          </span>
        </button>
      </li>)}
    </ul>}
    {cursor && <Button type="button" variant="outline" disabled={locked}
      onClick={() => void run({ operation: "list", cursor })}>More cases</Button>}
    {selected && <article className="space-y-4 rounded-md border p-4" aria-label="Support case detail">
      <div>
        <h3 className="break-words text-lg font-semibold">{selected.subject}</h3>
        <p className="text-sm text-muted-foreground">
          {selected.status === "open" ? "Open" : "Resolved"} · Case {selected.id}
        </p>
        {isOperator && <dl className="mt-2 space-y-1 text-sm">
          <div><dt className="inline font-medium">Owner </dt><dd className="inline break-all">
            {selected.assignee_subject === subject ? "You" : selected.assignee_subject ?? "Unassigned"}
          </dd></div>
          <div><dt className="inline font-medium">Delivery </dt><dd className="inline">{deliveryDisplay[selected.delivery_status]}</dd></div>
          {selected.source_reference && <div>
            <dt className="inline font-medium">Source </dt><dd className="inline break-all">{selected.source_reference}</dd>
          </div>}
        </dl>}
      </div>
      {selected.older_messages_cursor && <Button type="button" variant="outline" disabled={locked}
        onClick={() => {
          const before = selected.older_messages_cursor;
          if (before) void run({ operation: "read", id: selected.id, before });
        }}>Load earlier replies</Button>}
      <ol className="space-y-3">
        {selected.messages.map(message => <li key={message.id} className="rounded-md bg-muted p-3">
          <p className="flex flex-wrap gap-2 text-sm font-medium">
            {message.actor === "operator" ? "Support" : "Customer"}
            <time dateTime={message.created_at} className="font-normal text-muted-foreground">
              {new Date(message.created_at).toLocaleString()}
            </time>
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words">{message.body}</p>
        </li>)}
      </ol>
      {selected.status === "open" && <form className="space-y-3" onSubmit={sendReply}>
        <label className="block">Reply
          <textarea className={fieldClass + " min-h-24"} value={replyBody} maxLength={4_000} required disabled={locked}
            onChange={event => setReplyBody(event.target.value)} />
        </label>
        <Button type="submit" disabled={locked}>Send reply</Button>
      </form>}
      <div className="flex flex-wrap gap-2">
        {selected.status === "resolved" && <Button type="button" variant="outline" disabled={locked}
          onClick={() => caseAction(selected.id, "reopen")}>Reopen case</Button>}
        {isOperator && selected.status === "open" && <>
          {selected.assignee_subject !== subject && <Button type="button" variant="outline" disabled={locked}
            onClick={() => caseAction(selected.id, "assign")}>Assign to me</Button>}
          <Button type="button" variant="outline" disabled={locked}
            onClick={() => caseAction(selected.id, "resolve")}>Resolve case</Button>
        </>}
      </div>
    </article>}
  </section>;
}
