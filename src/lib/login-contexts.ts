import { publicSetting } from "./public-runtime-config";
import { getUserServiceBaseUrl } from "./service-urls";

export async function loginContexts(token: string, signal?: AbortSignal) {
  const base = getUserServiceBaseUrl() + "/api/v1/authority";
  const options = { headers: { Authorization: `Bearer ${token}` }, signal, cache: "no-store" as const };
  const current = await fetch(base + "/contexts", options);
  const landing = publicSetting("NEXT_PUBLIC_LOGIN_TENANT_ID");
  if (!current.ok || !landing) return current;
  const data = await current.clone().json();
  if (!Array.isArray(data.tenants) || data.tenants.length > 0) return current;
  const enrolled = await fetch(base + "/login-tenant", { ...options, method: "POST" });
  if (!enrolled.ok) return enrolled;
  return fetch(base + "/contexts", options);
}
