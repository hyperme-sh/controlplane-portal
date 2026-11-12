"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTenantSession } from "@/components/tenant-session-context";

import { CopyId } from "@/app/dashboard/hypermesh/brand-axes";
import { useHypermeshLeases } from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";
import {
  hypermeshChatOrigin,
  curlChat,
  editorSetup,
  openaiChat,
} from "@/lib/hypermesh-chat";

export function RenterAccessPage() {
  const controls = usePortalControls();
  const session = useTenantSession();
  const selectedId = useSearchParams().get("lease");
  const allowed = Boolean(controls.data?.can_see_leases) && !controls.isError && !session.switching && !session.switchError && session.tokenKind === "tenant_session";
  const leases = useHypermeshLeases(allowed);
  const active = (leases.data ?? []).filter((row) => row.status === "active" && row.catalog_id);
  const selected = !allowed || leases.isError ? undefined : selectedId ? (leases.data ?? []).find(row => row.id === selectedId) : active.length === 1 ? active[0] : undefined;
  const model = selected?.status === "active" ? selected.catalog_id : null;
  const keysUrl = "/dashboard/hypermesh/renter/keys" + (selected ? `?lease=${encodeURIComponent(selected.id)}` : "");
  let unavailable = null;
  if (session.switching) unavailable = <p role="status">Loading access…</p>;
  else if (session.switchError || controls.isError) unavailable = <p role="alert">Rental access is unavailable. <button onClick={() => session.switchError ? session.refresh?.() : void controls.refetch()}>Retry access</button></p>;
  else if (session.tokenKind !== "tenant_session") unavailable = <p>Select a scope to view rental instructions. <Link href="/dashboard">Return to overview</Link></p>;
  else if (!controls.data) unavailable = <p role="status">Loading access…</p>;
  else if (!allowed) unavailable = <p role="alert">You do not have access to rentals in this scope.</p>;
  else if (leases.isError) unavailable = <p role="alert">Rentals could not be loaded. <button onClick={() => void leases.refetch()}>Retry rentals</button></p>;
  else if (leases.data === undefined) unavailable = <p role="status">Loading leases…</p>;
  else if (selectedId && !selected) unavailable = <p>Rental unavailable.</p>;
  else if (selected && !model) unavailable = <p>This rental is not ready for connection instructions. <Link href={`/dashboard/hypermesh/renter/leases/${encodeURIComponent(selected.id)}`}>View rental status</Link></p>;
  else if (!active.length) unavailable = <p>No active rentals. <Link href="/dashboard/hypermesh/renter/leases">View your rentals</Link></p>;

  return (
    <div className="space-y-6">
      <header>
        <h1>Call your lease</h1>
        <p className="hm-muted mt-1 text-sm">
          Chat and the API use the router at {hypermeshChatOrigin()}. This
          page does not send a prompt. Mint a renter key on{" "}
          <Link href={keysUrl}>Keys</Link>.
        </p>
      </header>

      {unavailable ? unavailable : <>
      <section className="hm-panel" aria-labelledby="hm-access-lease">
        <h2 id="hm-access-lease">Select rental</h2>
        <ul className="space-y-2" aria-label="Active rentals">
          {active.map(row => <li key={row.id}>
            <Link aria-current={selected?.id === row.id ? "true" : undefined}
              href={`/dashboard/hypermesh/renter/access?lease=${encodeURIComponent(row.id)}`}>
              {row.catalog_id} · {row.id}
            </Link> <CopyId value={row.id} label="lease id" />
          </li>)}
        </ul>
        {!selected && <p>Choose a rental to see its connection instructions.</p>}
      </section>
      {model && <>
      <section className="hm-panel" aria-labelledby="hm-access-ui">
        <h2 id="hm-access-ui">UI</h2>
        <p className="text-sm">
          Open{" "}
          <a href={hypermeshChatOrigin()}>{hypermeshChatOrigin()}</a> with a
          renter key. The base URL is {hypermeshChatOrigin()}/v1. The portal is
          not the chat host.
        </p>
      </section>

      <section className="hm-panel" aria-labelledby="hm-access-editor">
        <h2 id="hm-access-editor">Editor</h2>
        <pre className="hm-mono whitespace-pre-wrap text-xs">{editorSetup()}</pre>
      </section>

      <section className="hm-panel" aria-labelledby="hm-access-cli">
        <h2 id="hm-access-cli">CLI</h2>
        <pre className="hm-mono whitespace-pre-wrap text-xs">{curlChat(model)}</pre>
      </section>

      <section className="hm-panel" aria-labelledby="hm-access-sdk">
        <h2 id="hm-access-sdk">SDK / LLM</h2>
        <p className="hm-muted mb-2 text-sm">
          Any OpenAI-compatible client. Base URL plus the bearer key. No lease
          id and no X-Tenant-ID.
        </p>
        <pre className="hm-mono whitespace-pre-wrap text-xs">{openaiChat(model)}</pre>
      </section>
      </>}
      </>}
    </div>
  );
}
