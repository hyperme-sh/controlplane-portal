"use client";
import { useState } from "react";
import { useHostHold } from "@/hooks/use-host-hold";

export function HostHoldPanel({
  deviceId,
  serial,
  canClear,
}: {
  deviceId: string;
  serial: string;
  /**
   * Only the host's organization or host support may read the hold details
   * or clear the hold. Other callers get a short notice and no request.
   */
  canClear: boolean;
}) {
  if (!canClear) {
    return (
      <section className="hm-panel space-y-3" aria-label={"Scheduling hold for " + serial}>
        <h2>{serial}: scheduling hold</h2>
        <p>This host is on a scheduling hold. Only this host&apos;s organization or host support can see the details or clear the hold.</p>
      </section>
    );
  }
  return <OwnHostHoldPanel deviceId={deviceId} serial={serial} />;
}

function OwnHostHoldPanel({ deviceId, serial }: { deviceId: string; serial: string }) {
  const { query, clear } = useHostHold(deviceId);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const hold = query.data;
  return (
    <section className="hm-panel space-y-3" aria-label={"Scheduling hold for " + serial}>
      <h2>{serial}: scheduling hold</h2>
      {query.isPending && <p>Loading hold details…</p>}
      {query.isError && <p role="alert">Could not load hold details. <button type="button" onClick={() => void query.refetch()}>Retry</button></p>}
      {hold && <>
        <p><strong>State:</strong> {hold.state}</p>
        <p>{hold.reason}</p>
        {hold.held_at && <p>Held since {new Date(hold.held_at).toLocaleString()}</p>}
        {hold.expires_at && <p>Expires {new Date(hold.expires_at).toLocaleString()}</p>}
        {hold.catalog_id && <p>Model: {hold.catalog_id}</p>}
        {hold.job_id && <p>Job {hold.job_id} · {hold.job_status}</p>}
        {hold.waiting_reason && <p role="status">{hold.waiting_reason}</p>}
        <p>{hold.next_steps}</p>
        {hold.remaining_requirements.length > 0 && <div>
          <h3>Other requirements before this host can accept work</h3>
          <ul>{hold.remaining_requirements.map(item => <li key={item}>{item}</li>)}</ul>
        </div>}
        {hold.held && <form className="space-y-3" onSubmit={event => {
          event.preventDefault();
          if (confirmed && reason.trim().length >= 3 && !clear.isPending) clear.mutate(reason.trim());
        }}>
          <p>Clearing closes this certification window and cancels its pending certification job. It does not stop a benchmark already running on the machine, certify the host, enable selling, or itself end an active lease.</p>
          {hold.state === "preempting" && <p role="alert"><strong>A queued lease-stop is not cancelled by clearing this hold and may still end the active lease.</strong></p>}
          <label className="block">What did you resolve?
            <textarea className="block w-full" value={reason} maxLength={240} minLength={3} required
              onChange={event => setReason(event.target.value)} />
          </label>
          <label className="block">
            <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
            {" "}I have stopped any benchmark still running and understand the remaining requirements.
          </label>
          <button type="submit" disabled={!confirmed || reason.trim().length < 3 || clear.isPending}>
            {clear.isPending ? "Clearing…" : "Clear scheduling hold"}
          </button>
        </form>}
        {!hold.held && <p role="status">Scheduling hold is clear.</p>}
      </>}
      {clear.isError && <p role="alert">{clear.error.message || "Could not clear the hold. Try again."}</p>}
    </section>
  );
}
