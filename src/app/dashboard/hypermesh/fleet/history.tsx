"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ACTION_LABEL, type ActionDraft, type ActionState, type FleetApi, type FleetRole, type HistoryRow,
} from "./plane-api";
import { dateLabel, Failure, inputClass, reasonLabel, Sample } from "./shared";

export const fleetQueryKey = (authority: string) => ["hypermesh", "fleet", authority] as const;

function stateLabel(value: string) {
  return value ? value[0].toUpperCase() + value.slice(1) : "Unknown";
}

export function ActionHistory({ api, role, authority, enabled, selected, select, hostName, rows, retry }: {
  api: FleetApi;
  role: FleetRole;
  authority: string;
  enabled: boolean;
  selected: string;
  select: (id: string) => void;
  rows: HistoryRow[];
  hostName: (id: string) => string;
  retry: (draft: ActionDraft) => void;
}) {
  const queryClient = useQueryClient();
  const key = fleetQueryKey(authority);
  const detail = useQuery({
    queryKey: [...key, "action", selected], enabled: enabled && Boolean(selected),
    queryFn: ({ signal }) => api.detail(role, selected, signal),
    retry: false,
    refetchInterval: query => {
      const action = query.state.data;
      if (!action) return false;
      return action.targets.some(item => item.state === "queued" || item.state === "running") ||
        (!action.cancelled_at && action.terms.action.kind === "benchmark" && Boolean(action.terms.action.interval_seconds))
        ? 15_000 : false;
    },
  });
  const action = detail.data;
  const runs = useQuery({
    queryKey: [...key, "runs", selected], enabled: enabled && Boolean(selected && action?.kind === "benchmark"),
    queryFn: ({ signal }) => api.runs(role, selected, signal),
    retry: false,
    refetchInterval: 15_000,
  });

  return <div className="space-y-4">
    {rows.length ? <label className="block text-sm font-medium">Action history
      <select className={inputClass} value={selected} onChange={event => select(event.target.value)}>
        <option value="">Select an action</option>
        {rows.map(row => <option key={row.request_id} value={row.request_id}>
          {ACTION_LABEL[row.kind] ?? row.kind} · {dateLabel(row.created_at)} · {row.request_id.slice(0, 8)}
        </option>)}
      </select>
    </label> : <p className="hm-muted text-sm">No actions recorded in this scope yet.</p>}
    {selected && detail.isPending && <p role="status">Loading action details…</p>}
    <Failure error={detail.error || runs.error} />
    {action && <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3>{ACTION_LABEL[action.kind] ?? action.kind}</h3>
          <p className="hm-muted text-sm">{dateLabel(action.created_at)}</p>
        </div>
        {role === "admin" && action.terms.action.kind === "benchmark" && action.terms.action.interval_seconds
          && !action.cancelled_at && <CancelSchedule api={api} key={action.request_id} id={action.request_id} done={() => {
            void queryClient.invalidateQueries({ queryKey: key });
          }} />}
      </header>
      {action.cancelled_at && <p role="status" className="hm-muted text-sm">Future runs cancelled {dateLabel(action.cancelled_at)}.</p>}
      <ActionBinding action={action} />
      <div className="space-y-2">
        <h4 className="text-sm font-semibold">Host outcomes</h4>
        <ul className="divide-y divide-current/10">
          {action.targets.map(item => <li key={item.device_id} className="py-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="break-all font-medium">{hostName(item.device_id)}</span>
              <span>{stateLabel(item.state)}</span>
            </div>
            {item.reason && <p className="hm-muted">{reasonLabel(item.reason)}</p>}
            <Sample sample={item.measurement} />
            {item.state === "retryable" && action.terms.action.kind === "benchmark" && (
              role === "admin"
                ? <button type="button" className="hm-btn mt-2" onClick={() => {
                  const previous = action.terms.action;
                  if (previous.kind === "benchmark") retry({
                    selector: { device_ids: [item.device_id] },
                    action: { kind: "benchmark", revision_id: previous.revision_id, bundle: previous.bundle },
                  });
                }}>Prepare another run</button>
                : <p className="hm-muted text-xs">A network admin can request another benchmark.</p>
            )}
          </li>)}
        </ul>
      </div>
      {runs.data?.length ? <details className="border-t border-current/20 pt-3">
        <summary className="cursor-pointer text-sm font-semibold">Benchmark runs</summary>
        <ul className="divide-y divide-current/10">
          {runs.data.map(run => <li key={run.job_id} className="space-y-1 py-3 text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="break-all font-medium">{hostName(run.device_id)}</span>
              <span>{run.state === "completed" ? "Benchmark passed" : stateLabel(run.state)}</span>
            </div>
            <p className="hm-muted">{dateLabel(run.started_at)}{run.artifact.bundle ? ` · ${run.artifact.bundle}` : ""}</p>
            {run.reason && <p>{reasonLabel(run.reason)}</p>}
            {run.artifact.file_hash && <p className="hm-muted break-all text-xs">Model {run.artifact.file_hash}</p>}
            {run.artifact.model_revision && <p className="hm-muted break-all text-xs">Revision {run.artifact.model_revision}</p>}
            {run.artifact.runtime && <p className="hm-muted text-xs">{run.artifact.runtime}{run.artifact.class_id ? ` · ${run.artifact.class_id}` : ""}</p>}
            <Sample sample={run.measurement} />
          </li>)}
        </ul>
      </details> : null}
    </div>}
  </div>;
}

function ActionBinding({ action }: { action: ActionState }) {
  const terms = action.terms.action;
  if (terms.kind === "pause") return <p className="hm-muted text-sm">{terms.held ? "Pause selling" : "Clear this role’s selling hold"}</p>;
  if (terms.kind === "model-block") return <p className="hm-muted text-sm">
    {terms.blocked ? "Block model " : "Remove model block for "}<span className="font-mono">{terms.model_id}</span>
  </p>;
  if (terms.kind === "software") return <p className="hm-muted break-all text-sm">
    {terms.command.action === "update" ? "Update to " : "Revert to "}<code>{terms.command.target_sha256}</code>
  </p>;
  if (terms.kind !== "benchmark") return null;
  return <dl className="grid gap-2 rounded-md border border-current/20 p-3 text-xs sm:grid-cols-2">
    <div className="sm:col-span-2"><dt className="hm-muted">Model revision</dt><dd className="break-all font-mono">{terms.revision_id}</dd></div>
    <div><dt className="hm-muted">Bundle</dt><dd>{terms.bundle}</dd></div>
    <div><dt className="hm-muted">Schedule</dt><dd>{terms.interval_seconds ? `Every ${terms.interval_seconds / 3600} hours` : "One run"}</dd></div>
  </dl>;
}

function CancelSchedule({ api, id, done }: { api: FleetApi; id: string; done: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const cancel = useMutation({ mutationFn: () => api.cancel(id), onSuccess: done });
  return <div className="space-y-2">
    {!confirm
      ? <button type="button" className="hm-btn" onClick={() => setConfirm(true)}>Cancel future runs</button>
      : <div className="space-y-2">
        <p className="text-xs">An already assigned run can still finish.</p>
        <button type="button" className="hm-btn" disabled={cancel.isPending || cancel.isSuccess} onClick={() => cancel.mutate()}>
          Confirm cancellation
        </button>
        {" "}<button type="button" className="text-sm underline" disabled={cancel.isPending} onClick={() => setConfirm(false)}>Keep schedule</button>
      </div>}
    <Failure error={cancel.error} />
  </div>;
}
