import createClient from "openapi-fetch";

import { buildGatewayHeaders, type GatewayAuthMode } from "@/lib/gateway-headers";
import type { paths } from "@/lib/schema/panopticon-api";

export type GatewayAuthSnapshot = {
  mode: GatewayAuthMode;
  accessToken: string | null;
  apiKey: string | null;
  tenantId: string | null;
};

/** Module-level snapshot updated by `GatewayAuthSync` so the openapi-fetch middleware stays current. */
let snapshot: GatewayAuthSnapshot = {
  mode: "oidc",
  accessToken: null,
  apiKey: null,
  tenantId: null,
};

export function setGatewayAuthSnapshot(next: GatewayAuthSnapshot): void {
  snapshot = next;
}

export function getGatewayBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_GATEWAY_URL?.replace(/\/$/, "") ??
    "http://127.0.0.1:8000"
  );
}

export const panopticonGateway = createClient<paths>({
  baseUrl: getGatewayBaseUrl(),
});

panopticonGateway.use({
  onRequest({ request }) {
    const auth = buildGatewayHeaders({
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
});
