"use client";

import Link from "next/link";

import { CopyId } from "@/app/dashboard/hypermesh/brand-axes";
import { useHypermeshLeases } from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";
import {
  HYPERMESH_CHAT_ORIGIN,
  LEASE_ID_PLACEHOLDER,
  curlChat,
  openaiChat,
} from "@/lib/hypermesh-chat";

export function RenterAccessPage() {
  const { data: controls } = usePortalControls();
  const leases = useHypermeshLeases(Boolean(controls?.can_see_leases));
  const active = (leases.data ?? []).filter((row) => row.status === "active");
  const leaseId = active[0]?.id ?? LEASE_ID_PLACEHOLDER;

  return (
    <div className="space-y-6">
      <header>
        <h1>Call your lease</h1>
        <p className="hm-muted mt-1 text-sm">
          Chat and the API use the router at {HYPERMESH_CHAT_ORIGIN}. This
          page does not send a prompt. Mint a renter key on{" "}
          <Link href="/dashboard/hypermesh/renter/keys">Keys</Link>.
        </p>
      </header>

      <section className="hm-panel" aria-labelledby="hm-access-lease">
        <h2 id="hm-access-lease">Active lease</h2>
        {leases.isLoading ? (
          <p className="hm-muted text-sm">Loading leases</p>
        ) : active.length === 0 ? (
          <p className="hm-muted text-sm">
            No active lease. The samples below use {LEASE_ID_PLACEHOLDER} until
            one is active.
          </p>
        ) : (
          <ul className="space-y-2">
            {active.map((row) => (
              <li key={row.id}>
                <span className="hm-mono text-sm">{row.catalog_id ?? row.class_id}</span>
                {" · "}
                <CopyId value={row.id} label="lease id" />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="hm-panel" aria-labelledby="hm-access-ui">
        <h2 id="hm-access-ui">UI</h2>
        <p className="text-sm">
          Open{" "}
          <a href={HYPERMESH_CHAT_ORIGIN}>{HYPERMESH_CHAT_ORIGIN}</a> with a
          renter key and the lease id in the body. The portal is not the chat
          host.
        </p>
      </section>

      <section className="hm-panel" aria-labelledby="hm-access-cli">
        <h2 id="hm-access-cli">CLI</h2>
        <pre className="hm-mono whitespace-pre-wrap text-xs">{curlChat(leaseId)}</pre>
      </section>

      <section className="hm-panel" aria-labelledby="hm-access-sdk">
        <h2 id="hm-access-sdk">SDK / LLM</h2>
        <p className="hm-muted mb-2 text-sm">
          Any OpenAI-compatible client. Put the lease id in the body.
        </p>
        <pre className="hm-mono whitespace-pre-wrap text-xs">{openaiChat(leaseId)}</pre>
      </section>
    </div>
  );
}
