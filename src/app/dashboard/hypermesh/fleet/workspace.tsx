"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";

import { certifiedLabel, sellLabel } from "../brand-axes";
import { ActionForm } from "./action-form";
import { ActionHistory, fleetQueryKey } from "./history";
import { ModelCatalog } from "./model-catalog";
import { createFleetApi, type ActionDraft, type ActionState, type FleetApi, type FleetRole, type ModelRevision, type ModelRow } from "./plane-api";
import { dateLabel, Failure } from "./shared";
import {
  CurrentScopeSelector, NetworkAdministrationScopeAction,
  useAuthorityScopeIdentity, useSelectedKeyScope, useSelectedNetworkAdministration,
} from "@/components/configured-scope-sync";
import { useTenantSession } from "@/components/tenant-session-context";
import { hypermeshHostsQueryKey, useOwnedHosts, type HostStatus } from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { useEdgeQueryEnabled } from "@/hooks/use-query-enabled";
import { portalGrantsFromControls } from "@/lib/portal-grants";
import { useTenant } from "@/lib/tenant-context";

export function FleetWorkspace() {
  const { data: session } = useSession();
  const { tenantId } = useTenant();
  const identity = useAuthorityScopeIdentity();
  const selected = useSelectedKeyScope();
  const authority = JSON.stringify([tenantId, session?.accountSubject ?? null, identity ?? selected ?? null]);
  return <FleetScope key={authority} authority={authority} tenantId={tenantId} />;
}

function FleetScope({ authority, tenantId }: { authority: string; tenantId: string | null }) {
  const edgeReady = useEdgeQueryEnabled();
  const selected = useSelectedKeyScope();
  const networkAdmin = useSelectedNetworkAdministration();
  const { tokenKind, switching, switchError, accessToken } = useTenantSession();
  const controls = usePortalControls();
  const authorizedLeaser = selected !== "network" && portalGrantsFromControls(controls.data).host;
  const role: FleetRole | null = networkAdmin ? "admin" : authorizedLeaser ? "leaser" : null;
  const ready = edgeReady && tokenKind === "tenant_session" && Boolean(accessToken) && !switching && !switchError;
  // Auth renewal resets the control queries. Keep same-scope drafts until
  // grants load again, and suspend the workspace while access is unconfirmed.
  const [previousRole, setPreviousRole] = useState<FleetRole | null>(null);
  const grantsKnown = ready && (networkAdmin || Boolean(controls.data));
  if (grantsKnown && role !== previousRole) setPreviousRole(role);
  const workspaceRole = grantsKnown ? role : previousRole;
  const enabled = grantsKnown && Boolean(role);
  const token = enabled ? accessToken : null;
  const api = useMemo(() => createFleetApi(tenantId, token), [tenantId, token]);

  return <div className="space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="space-y-1">
        <h1>Benchmarks and fleet</h1>
        {ready && role && <p className="hm-muted text-sm">{role === "admin" ? "Network administration" : "Your host organization"}</p>}
      </div>
      <CurrentScopeSelector id="fleet-authority-scope" label="Fleet scope" />
    </header>
    {!ready && <p role={switchError ? "alert" : "status"}>{switchError || (switching
      ? "Establishing your selected scope…" : "Sign in and select a scope to manage benchmarks or hosts.")}</p>}
    {ready && !role && <div className="hm-panel space-y-3">
      {controls.isLoading
        ? <p role="status">Checking your host access…</p>
        : <p role="status">Select network administration or a host organization with leaser access.</p>}
      <Failure error={controls.error} />
      <NetworkAdministrationScopeAction />
      <Link className="hm-btn-link" href="/dashboard/hypermesh">Return to Hypermesh</Link>
    </div>}
    {workspaceRole && <fieldset aria-label="Fleet workspace" disabled={!enabled}>
      <ScopedWorkspace api={api} key={workspaceRole} role={workspaceRole} authority={authority} enabled={enabled} tenantId={tenantId} />
    </fieldset>}
  </div>;
}

function ScopedWorkspace({ api, role, authority, enabled, tenantId }: {
  api: FleetApi; role: FleetRole; authority: string; enabled: boolean; tenantId: string | null;
}) {
  const queryClient = useQueryClient();
  const key = fleetQueryKey(authority);
  const history = useQuery({
    queryKey: [...key, "history"], queryFn: ({ signal }) => api.history(role, signal), enabled, retry: false,
  });
  const models = useQuery({
    queryKey: [...key, "models"], queryFn: ({ signal }) => api.models(signal), enabled: enabled && role === "admin", retry: false,
  });
  const owned = useOwnedHosts(enabled && role === "leaser");
  const hosts = (role === "leaser" ? owned.data ?? [] : []).filter(host => host.enrolled && !host.archived_at);
  const [selected, setSelected] = useState("");
  const [preset, setPreset] = useState<{ draft: ActionDraft; sequence: number }>();
  const [targetLabels, setTargetLabels] = useState<Record<string, string>>({});

  function modelSaved(revision: ModelRevision) {
    queryClient.setQueryData<ModelRow[]>([...key, "models"], rows => [
      { request_id: revision.revision_id, terms: revision }, ...(rows ?? []).filter(row => row.request_id !== revision.revision_id),
    ]);
    void queryClient.invalidateQueries({ queryKey: [...key, "models"] });
  }

  function actionApplied(action: ActionState) {
    queryClient.setQueryData([...key, "action", action.request_id], action);
    setSelected(action.request_id);
    void queryClient.invalidateQueries({ queryKey: key });
    if (role === "leaser") void queryClient.invalidateQueries({ queryKey: hypermeshHostsQueryKey(tenantId) });
  }

  function actionRetry(draft: ActionDraft) {
    setPreset(current => ({ draft, sequence: (current?.sequence ?? 0) + 1 }));
    document.getElementById("fleet-action-heading")?.scrollIntoView?.({ block: "nearest" });
  }

  function previewNames(names: Record<string, string>) {
    setTargetLabels(previous => ({ ...previous, ...names }));
  }

  return <>
    {role === "leaser" && <section className="hm-panel space-y-3" aria-labelledby="fleet-owned-heading">
      <h2 id="fleet-owned-heading">Your hosts</h2>
      <Failure error={owned.error} />
      {owned.isLoading && <p role="status">Loading owned hosts…</p>}
      {owned.data && !hosts.length && <p className="hm-muted">No enrolled hosts in this organization.</p>}
      {hosts.length > 0 && <OwnedHosts hosts={hosts} />}
    </section>}
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <ActionForm api={api} key={preset?.sequence ?? 0} role={role} models={models.data ?? []}
        hosts={hosts} preset={preset?.draft} applied={actionApplied} named={previewNames} />
      <section className="hm-panel space-y-4" aria-labelledby="fleet-history-heading">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="fleet-history-heading">Activity</h2>
          <button type="button" className="hm-btn" disabled={history.isFetching} onClick={() => {
            void queryClient.invalidateQueries({ queryKey: key });
            if (role === "leaser") void queryClient.invalidateQueries({ queryKey: hypermeshHostsQueryKey(tenantId) });
          }}>Refresh fleet</button>
        </header>
        {history.isPending ? <p role="status">Loading activity…</p> : <Failure error={history.error} />}
        {!history.isPending && !history.isError && <ActionHistory api={api} role={role} authority={authority} enabled={enabled}
          rows={history.data ?? []} selected={selected} select={setSelected} retry={actionRetry}
          hostName={id => {
            const host = hosts.find(row => row.id === id);
            return host?.host_name || host?.serial || targetLabels[id] || id;
          }} />}
      </section>
    </div>
    {role === "admin" && <>
      <Failure error={models.error} />
      <ModelCatalog api={api} rows={models.data ?? []} saved={modelSaved} />
    </>}
  </>;
}

function OwnedHosts({ hosts }: { hosts: HostStatus[] }) {
  return <div className="overflow-x-auto">
    <table className="w-full text-left text-sm">
      <thead className="hm-muted"><tr>
        <th scope="col" className="pr-3 pb-2">Host</th><th scope="col" className="pr-3 pb-2">Class</th>
        <th scope="col" className="pr-3 pb-2">Selling preference</th><th scope="col" className="pr-3 pb-2">Certification</th>
        <th scope="col" className="pr-3 pb-2">Readiness</th><th scope="col" className="pb-2">Last heartbeat</th>
      </tr></thead>
      <tbody className="divide-y divide-current/10">
        {hosts.map(host => <tr key={host.id}>
          <th scope="row" className="py-2 pr-3 font-medium">{host.host_name || host.serial}</th>
          <td className="py-2 pr-3">{host.class_id}</td>
          <td className="py-2 pr-3">{sellLabel(host.sell_state)}</td>
          <td className="py-2 pr-3">{host.certification_fresh === false && host.path_b_state === "green" ? "Needs certification" : certifiedLabel(host.path_b_state)}</td>
          <td className="py-2 pr-3">{host.reboot_required ? "Reboot required" : host.schedule_hold
            ? "Scheduling hold" : host.stale ? "Heartbeat stale" : "—"}</td>
          <td className="py-2">{host.last_heartbeat_at ? dateLabel(host.last_heartbeat_at) : "Awaiting heartbeat"}</td>
        </tr>)}
      </tbody>
    </table>
  </div>;
}
