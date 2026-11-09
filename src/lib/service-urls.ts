import { type PublicConfigKey, publicSetting } from "@/lib/public-runtime-config";

/** Browser calls use the public edge unless an explicit service URL is configured. */

function trimSlash(url: string): string {
  return url.replace(/\/$/, "");
}

export function publicApiUrl(override?: PublicConfigKey): string {
  const url = (override && publicSetting(override)?.trim()) || publicSetting("NEXT_PUBLIC_CPEDGE_URL")?.trim();
  if (!url) throw new Error("Portal API address is not configured.");
  return trimSlash(url);
}

export function getUserServiceBaseUrl(): string {
  return publicApiUrl("NEXT_PUBLIC_USER_SERVICE_URL");
}

export function getAclServiceBaseUrl(): string {
  return publicApiUrl("NEXT_PUBLIC_ACL_SERVICE_URL");
}

export function getMarketplaceServiceBaseUrl(): string {
  return publicApiUrl("NEXT_PUBLIC_MARKETPLACE_SERVICE_URL");
}

export function getPaymentServiceBaseUrl(): string {
  return publicApiUrl("NEXT_PUBLIC_PAYMENT_SERVICE_URL");
}

export function getAiServiceBaseUrl(): string {
  return publicApiUrl("NEXT_PUBLIC_AI_SERVICE_URL");
}

export function getApiKeysServiceBaseUrl(): string {
  return publicApiUrl("NEXT_PUBLIC_API_KEYS_SERVICE_URL");
}

export function getHypermeshRouterBaseUrl(): string {
  const configured = publicSetting("NEXT_PUBLIC_HYPERMESH_GATEWAY_URL")?.trim();
  if (!configured) throw new Error("IR router is not configured.");
  return trimSlash(configured);
}
