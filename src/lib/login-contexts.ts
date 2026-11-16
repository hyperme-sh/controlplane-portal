import {nightlySessionUrl} from './nightly-session-url';
import { publicSetting } from "./public-runtime-config";
import { getUserServiceBaseUrl } from "./service-urls";
import { validTenantId } from "./tenant-context";

export async function loginContexts(token: string, signal?: AbortSignal, nightly?: unknown) {
  const base = getUserServiceBaseUrl() + "/api/v1/authority";
  const options = { headers: { Authorization: `Bearer ${token}` }, signal, cache: "no-store" as const,
    credentials: nightly===undefined ? "omit" as const : "same-origin" as const, redirect: "error" as const };
  const current = await fetch(nightlySessionUrl(base + "/contexts",nightly), options);
  if(nightly!==undefined)return current;
  const landing = publicSetting("NEXT_PUBLIC_LOGIN_TENANT_ID");
  if (!current.ok || !validTenantId(landing ?? null)) return current;
  const data = await current.clone().json();
  if (!Array.isArray(data.tenants) || data.tenants.length > 0) return current;
  const enrolled = await fetch(base + "/login-tenant", { ...options, method: "POST" });
  // Only the User deployment chooses the destination. No caller-selected
  // tenant, organization, spending or administrative grants are sent.
  if (!enrolled.ok) return enrolled;
  if (enrolled.status !== 204) throw new Error("Unexpected login provisioning response");
  return fetch(nightlySessionUrl(base + "/contexts",nightly), options);
}
