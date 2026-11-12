import { serviceFetch, type ServiceName } from "./service-connectivity";
import { publicApiUrl } from "@/lib/service-urls";

import createClient, { type Middleware } from "openapi-fetch";

import { rejectedPresentedCredential } from "@/lib/credential-rejection";
import { buildEdgeHeaders, type EdgeAuthMode } from "@/lib/edge-headers";
import type { paths } from "@/lib/schema/spanopticon-api";
import {
  getAclServiceBaseUrl,
  getAiServiceBaseUrl,
  getApiKeysServiceBaseUrl,
  getMarketplaceServiceBaseUrl,
  getPaymentServiceBaseUrl,
  getUserServiceBaseUrl,
} from "@/lib/service-urls";

export type EdgeTokenKind = "none" | "oidc" | "tenant_session" | "api_key";

export type EdgeAuthSnapshot = {
  organizationId?: string | null;
  mode: EdgeAuthMode;
  accessToken: string | null;
  apiKey: string | null;
  tenantId: string | null;
  tokenKind: EdgeTokenKind;
};

let snapshot: EdgeAuthSnapshot = {
  mode: "oidc",
  accessToken: null,
  apiKey: null,
  tenantId: null,
  tokenKind: "none",
};

export function setGatewayAuthSnapshot(next: EdgeAuthSnapshot): void {
  snapshot = next;
}

export function getEdgeAuthSnapshot(): EdgeAuthSnapshot {
  return snapshot;
}

export function getGatewayBaseUrl(): string {
  return publicApiUrl();
}

const clientCache = new Map<
  string,
  ReturnType<typeof createClient<paths>>
>();

export function attachAuthMiddleware(
  client: { use(...middleware: Middleware[]): void }
): void {
  client.use({
    onRequest({ request }) {
      const auth = buildEdgeHeaders({
        mode: snapshot.mode,
        accessToken: snapshot.accessToken,
        apiKey: snapshot.apiKey,
        tenantId: snapshot.tenantId,
      });
      const h = new Headers(request.headers);
      const flat: Record<string, string> =
        auth instanceof Headers
          ? Object.fromEntries(auth.entries())
          : (auth as Record<string, string>);
      for (const [k, v] of Object.entries(flat)) {
        if (v) h.set(k, v);
      }
      return new Request(request, { headers: h });
    },
    onResponse({ request, response }) {
      if (typeof window !== "undefined") {
        const current = getEdgeAuthSnapshot();
        if (rejectedPresentedCredential({
          status: response.status,
          authorization: request.headers.get("Authorization"),
          tenantId: request.headers.get("X-Tenant-ID"),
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
      }
      return response;
    },
  });
}

/** Typed openapi-fetch client for any service; shares PKCE/API-key auth snapshot. */
export function getServiceClient(baseUrl: string, service: ServiceName = "gateway"): ReturnType<
  typeof createClient<paths>
> {
  const key = baseUrl.replace(/\/$/, "");
  const cacheKey = service + ":" + key;
  let c = clientCache.get(cacheKey);
  if (!c) {
    c = createClient<paths>({ baseUrl: key, fetch: request => serviceFetch(service, request) });
    attachAuthMiddleware(c);
    clientCache.set(cacheKey, c);
  }
  return c;
}

/** Same lazy pattern as the per-service clients (avoids constructing fetch at import). */
export function edgeClient(): ReturnType<typeof createClient<paths>> {
  return getServiceClient(getGatewayBaseUrl());
}

export function userServiceClient(): ReturnType<typeof createClient<paths>> {
  return getServiceClient(getUserServiceBaseUrl(), "user");
}

export function aclServiceClient(): ReturnType<typeof createClient<paths>> {
  return getServiceClient(getAclServiceBaseUrl(), "acl");
}

export function marketplaceServiceClient(): ReturnType<
  typeof createClient<paths>
> {
  return getServiceClient(getMarketplaceServiceBaseUrl(), "marketplace");
}

export function paymentServiceClient(): ReturnType<typeof createClient<paths>> {
  return getServiceClient(getPaymentServiceBaseUrl(), "payment");
}

export function aiServiceClient(): ReturnType<typeof createClient<paths>> {
  return getServiceClient(getAiServiceBaseUrl(), "ai");
}

export function apiKeysServiceClient(): ReturnType<
  typeof createClient<paths>
> {
  return getServiceClient(getApiKeysServiceBaseUrl(), "api-keys");
}
