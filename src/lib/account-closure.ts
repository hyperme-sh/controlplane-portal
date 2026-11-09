import { publicSetting } from "@/lib/public-runtime-config";

export class ClosureActionError extends Error {}

export type ClosureState = "closing" | "closed" | "deleting" | "deleted";
export type ClosureStatus = {
  subject: string;
  state: ClosureState;
  requested_at: string;
  source: "self_service" | "operator";
  closed_at: string | null;
  profile_deleted_at: string | null;
  financial_deleted_at: string | null;
  financial_hold: boolean;
};
const states: ClosureState[] = ["closing", "closed", "deleting", "deleted"];
const validDate = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value));
const nullableDate = (value: unknown): value is string | null => value === null || validDate(value);

export function closureStatus(value: unknown, subject: string): ClosureStatus {
  if (!value || typeof value !== "object") throw new ClosureActionError("We couldn’t confirm the result. Contact support to check the account’s status.");
  const data = value as Record<string, unknown>;
  if (data.subject !== subject || !states.includes(data.state as ClosureState)
      || !validDate(data.requested_at) || typeof data.source !== "string" || !["self_service", "operator"].includes(data.source)
      || !nullableDate(data.closed_at) || !nullableDate(data.profile_deleted_at)
      || !nullableDate(data.financial_deleted_at) || typeof data.financial_hold !== "boolean") {
    throw new ClosureActionError("We couldn’t confirm the result. Contact support to check the account’s status.");
  }
  return { subject, state: data.state as ClosureState, requested_at: data.requested_at,
    source: data.source as ClosureStatus["source"], closed_at: data.closed_at,
    profile_deleted_at: data.profile_deleted_at, financial_deleted_at: data.financial_deleted_at,
    financial_hold: data.financial_hold };
}

export function closureMessage(status: number): string {
  if (status === 401) return "Reconnect your account to continue.";
  if (status === 403) return "This account action is not permitted. Contact support.";
  if (status === 404) return "The selected account was not found.";
  if (status === 409) return "This closure requires support review.";
  if (status === 503) return "Account closure is currently unavailable. Contact support.";
  return "We couldn’t confirm the result. Contact support to check the account’s status.";
}

export async function closureRequest(token: string, path: string, signal: AbortSignal, body?: object): Promise<Response> {
  const base = publicSetting("NEXT_PUBLIC_USER_SERVICE_URL")?.trim()
    || publicSetting("NEXT_PUBLIC_CPEDGE_URL")?.trim();
  if (!base) throw new ClosureActionError(closureMessage(503));
  return fetch(`${base.replace(/\/$/, "")}${path}`, {
    method: body ? "POST" : "GET", cache: "no-store", redirect: "error", credentials: "omit",
    signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

/** Navigation only; the API verifies native signature, audience, role and client. */
export function closureOperatorVisible(token: string | undefined): boolean {
  try {
    if (!token || token.split(".").length !== 3) return false;
    const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const data = JSON.parse(atob(encoded + "=".repeat((4 - encoded.length % 4) % 4)));
    const roles = data.realm_access?.roles;
    const audiences = typeof data.aud === "string" ? [data.aud] : data.aud;
    return Array.isArray(roles) && roles.includes("account:close") && Array.isArray(audiences)
      && audiences.includes("spanopticon-account-closure") && !data.spanopticon_auth && !data.purpose;
  } catch { return false; }
}
