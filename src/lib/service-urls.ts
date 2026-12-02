import { reportConnectivity, type ServiceName } from "./service-connectivity";
import { type PublicConfigKey, publicSetting, usesInternalQuota } from "@/lib/public-runtime-config";

/** Browser calls use the public edge unless an explicit service URL is configured. */

function trimSlash(url: string): string {
  return url.replace(/\/$/, "");
}

export function publicApiUrl(service: ServiceName = "gateway", override?: PublicConfigKey): string {
  if (service === "payment" && usesInternalQuota()) {
    throw new Error("Hosted payment is disabled for this installation.");
  }
  const url = (override && publicSetting(override)?.trim()) || publicSetting("NEXT_PUBLIC_CPEDGE_URL")?.trim();
  if (!url) {
    reportConnectivity(service, "missing-address");
    throw new Error("Portal API address is not configured.");
  }
  return trimSlash(url);
}

export function getUserServiceBaseUrl(): string {
  return publicApiUrl("user", "NEXT_PUBLIC_USER_SERVICE_URL");
}

export function getAclServiceBaseUrl(): string {
  return publicApiUrl("acl", "NEXT_PUBLIC_ACL_SERVICE_URL");
}

export function getMarketplaceServiceBaseUrl(): string {
  return publicApiUrl("marketplace", "NEXT_PUBLIC_MARKETPLACE_SERVICE_URL");
}

export function getPaymentServiceBaseUrl(): string {
  return publicApiUrl("payment", "NEXT_PUBLIC_PAYMENT_SERVICE_URL");
}

export function getAiServiceBaseUrl(): string {
  return publicApiUrl("ai", "NEXT_PUBLIC_AI_SERVICE_URL");
}

export function getApiKeysServiceBaseUrl(): string {
  return publicApiUrl("api-keys", "NEXT_PUBLIC_API_KEYS_SERVICE_URL");
}

export function getHypermeshRouterBaseUrl(): string {
  const configured = publicSetting("NEXT_PUBLIC_HYPERMESH_GATEWAY_URL")?.trim();
  if (!configured) {
    reportConnectivity("router", "missing-address");
    throw new Error("IR router is not configured.");
  }
  return trimSlash(configured);
}
