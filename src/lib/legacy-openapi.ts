/** Archived monolith clients for deployments that have not adopted scoped owners.
 * These routes are not represented as current service contracts. Scoped consoles
 * refuse them before sending credentials or making a mutation.
 */
import createClient from "openapi-fetch";
import type { paths } from "./schema/legacy-monolith-api";
import { attachAuthMiddleware, getGatewayBaseUrl } from "./edge-openapi";
import { publicSetting } from "./public-runtime-config";
import { serviceFetch, type ServiceName } from "./service-connectivity";
import { getAclServiceBaseUrl, getAiServiceBaseUrl, getMarketplaceServiceBaseUrl } from "./service-urls";
import type { SociACLShareLinkOwnerView } from "./sociacl-helpers";

// The previous Portal maintained this additive legacy operation by hand. Keep
// that compatibility separate from both immutable snapshots and current owners.
type LegacyPaths = Omit<paths, "/api/v1/acl/sociacl/shares"> & {
  "/api/v1/acl/sociacl/shares": Omit<paths["/api/v1/acl/sociacl/shares"], "get"> & {
    get: { responses: { 200: { headers: Record<string, unknown>; content: { "application/json": SociACLShareLinkOwnerView[] } } } };
  };
};

const clients = new Map<string, ReturnType<typeof createClient<LegacyPaths>>>();

function client(url: string, service: ServiceName) {
  const key = `${service}:${url}`;
  let result = clients.get(key);
  if (!result) {
    result = createClient<LegacyPaths>({
      baseUrl: url,
      fetch: request => {
        if (publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") === "true") {
          throw new Error("This feature is unavailable in the configured service contracts.");
        }
        return serviceFetch(service, request);
      },
    });
    attachAuthMiddleware(result);
    clients.set(key, result);
  }
  return result;
}

export const legacyEdgeClient = () => client(getGatewayBaseUrl(), "gateway");
export const legacyAclServiceClient = () => client(getAclServiceBaseUrl(), "acl");
export const legacyAiServiceClient = () => client(getAiServiceBaseUrl(), "ai");
export const legacyMarketplaceServiceClient = () => client(getMarketplaceServiceBaseUrl(), "marketplace");
