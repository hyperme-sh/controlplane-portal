import { serviceFetch } from "./service-connectivity";
import { rejectedPresentedCredential } from "@/lib/credential-rejection";
import { buildEdgeHeaders } from "@/lib/edge-headers";
import { getEdgeAuthSnapshot, getGatewayBaseUrl } from "@/lib/edge-openapi";
import { getApiKeysServiceBaseUrl, getPaymentServiceBaseUrl, getUserServiceBaseUrl } from "@/lib/service-urls";

export class PortalFetchError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "PortalFetchError";
    this.status = status;
  }
}

export function portalFetchStatus(error: unknown): number | undefined {
  return error instanceof PortalFetchError ? error.status : undefined;
}

function mergeAuth(init?: RequestInit): Headers {
  const snap = getEdgeAuthSnapshot();
  const headers = new Headers(init?.headers);
  const auth = buildEdgeHeaders({
    mode: snap.mode,
    accessToken: snap.accessToken,
    apiKey: snap.apiKey,
    tenantId: snap.tenantId,
  });
  const flat =
    auth instanceof Headers
      ? Object.fromEntries(auth.entries())
      : (auth as Record<string, string>);
  for (const [k, v] of Object.entries(flat)) {
    if (v) headers.set(k, v);
  }
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return headers;
}

async function readJson<T>(res: Response, label: string, headers: Headers): Promise<T> {
  if (!res.ok) {
    const current = getEdgeAuthSnapshot();
    if (typeof window !== "undefined" && rejectedPresentedCredential({
      status: res.status,
      authorization: headers.get("Authorization"),
      tenantId: headers.get("X-Tenant-ID"),
      accessToken: current.accessToken,
      currentTenantId: current.tenantId,
    })) {
      if (current.tokenKind === "tenant_session") {
        window.dispatchEvent(new CustomEvent("portal:refresh-tenant", {
          detail: { accessToken: current.accessToken, tenantId: current.tenantId },
        }));
      } else if (current.tokenKind === "oidc") {
        window.dispatchEvent(new Event("portal:reauthenticate"));
      }
    }
    let detail = `${label}: ${res.status}`;
    try {
      const body = (await res.json()) as { detail?: unknown; error?: unknown };
      if (typeof body.detail === "string" && body.detail) detail = body.detail;
      else if (Array.isArray(body.detail)) {
        const issues = body.detail.flatMap(issue => typeof issue?.msg === "string"
          ? [issue.msg]
          : []);
        if (issues.length) detail = issues.slice(0, 4).join(" ");
      } else if (typeof body.error === "string" && body.error) detail = body.error;
    } catch {
      /* keep status text */
    }
    throw new PortalFetchError(detail, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export async function userServiceFetch<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const headers = mergeAuth(init);
  const res = await serviceFetch("user", `${getUserServiceBaseUrl()}${path}`, {
    ...init,
    headers,
  });
  return readJson<T>(res, path, headers);
}

export async function apiKeysFetch<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const headers = mergeAuth(init);
  const res = await serviceFetch("api-keys", `${getApiKeysServiceBaseUrl()}${path}`, {
    ...init,
    headers,
  });
  return readJson<T>(res, path, headers);
}

export async function hypermeshFetch<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const headers = mergeAuth(init);
  const res = await serviceFetch("gateway", `${getGatewayBaseUrl()}${path}`, {
    ...init,
    headers,
  });
  return readJson<T>(res, path, headers);
}

/** Bind optional Hypermesh list routes that are not on every plane yet. */
export async function hypermeshFetchAllowMissing<T>(
  path: string,
  init?: RequestInit
): Promise<T | null> {
  const headers = mergeAuth(init);
  const res = await serviceFetch("gateway", `${getGatewayBaseUrl()}${path}`, {
    ...init,
    headers,
  });
  if (res.status === 404) return null;
  return readJson<T>(res, path, headers);
}


export async function paymentServiceFetch<T>(path: string, init: RequestInit): Promise<T> {
  const headers = mergeAuth(init);
  const response = await serviceFetch("payment", `${getPaymentServiceBaseUrl()}${path}`, {
    ...init, headers, cache: "no-store", redirect: "error",
  });
  return readJson<T>(response, path, headers);
}
