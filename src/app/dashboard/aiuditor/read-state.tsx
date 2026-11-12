"use client";

import Link from "next/link";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { useTenantSession } from "@/components/tenant-session-context";
import { portalFetchStatus } from "@/lib/portal-fetch";

export function useAiuditorReadAccess(exportOnly = false) {
  const controls = usePortalControls();
  const session = useTenantSession();
  const data = controls.data;
  const granted = Boolean(exportOnly ? data?.can_export_ir_receipts :
    data?.org_admin || data?.can_use_ir_door || data?.can_export_ir_receipts);
  return { controls, session, allowed: granted && !controls.isError &&
    !session.switching && !session.switchError && session.tokenKind === "tenant_session" };
}

type ReadQuery = { data: unknown; isError: boolean; error: unknown; refetch: () => unknown };

/** Hide cached rows and actions whenever their current authority or read fails. */
export function aiuditorReadState(access: ReturnType<typeof useAiuditorReadAccess>, query: ReadQuery, label: string) {
  const { controls, session, allowed } = access;
  if (session.switching) return <p role="status">Loading access…</p>;
  if (session.switchError) return <p role="alert">Your scope is unavailable. {session.refresh ? <button type="button" onClick={session.refresh}>Retry access</button> : <Link href="/dashboard">Return to overview</Link>}</p>;
  if (session.tokenKind !== "tenant_session") return <p>Select a scope to continue. <Link href="/dashboard">Return to overview</Link></p>;
  if (controls.isError) return <p role="alert">{portalFetchStatus(controls.error) === 403 ? "Access was denied." : "Access could not be loaded."} <button type="button" onClick={() => void controls.refetch()}>Retry access</button></p>;
  if (!controls.data) return <p role="status">Loading access…</p>;
  if (!allowed) return <p role="alert">You do not have access to this AIuditor list.</p>;
  if (query.isError) {
    const denied = portalFetchStatus(query.error) === 403;
    return <p role="alert">{denied ? "Access to this list was denied." : `${label} could not be loaded.`} <button type="button" onClick={() => void query.refetch()}>Retry list</button></p>;
  }
  if (query.data === undefined) return <p role="status">Loading {label.toLowerCase()}…</p>;
  return null;
}
