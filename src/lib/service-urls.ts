import { publicSetting } from "@/lib/public-runtime-config";

/** Browser calls use the public edge unless an explicit service URL is configured. */

function trimSlash(url: string): string {
  return url.replace(/\/$/, "");
}

export function getUserServiceBaseUrl(): string {
  return trimSlash(
    publicSetting("NEXT_PUBLIC_USER_SERVICE_URL")?.trim() ||
      publicSetting("NEXT_PUBLIC_CPEDGE_URL")?.trim() ||
      "http://127.0.0.1:8002"
  );
}

export function getAclServiceBaseUrl(): string {
  return trimSlash(
    publicSetting("NEXT_PUBLIC_ACL_SERVICE_URL")?.trim() ||
      publicSetting("NEXT_PUBLIC_CPEDGE_URL")?.trim() ||
      "http://127.0.0.1:8004"
  );
}

export function getMarketplaceServiceBaseUrl(): string {
  return trimSlash(
    publicSetting("NEXT_PUBLIC_MARKETPLACE_SERVICE_URL")?.trim() ||
      publicSetting("NEXT_PUBLIC_CPEDGE_URL")?.trim() ||
      "http://127.0.0.1:8005"
  );
}

export function getPaymentServiceBaseUrl(): string {
  return trimSlash(
    publicSetting("NEXT_PUBLIC_PAYMENT_SERVICE_URL")?.trim() ||
      publicSetting("NEXT_PUBLIC_CPEDGE_URL")?.trim() ||
      "http://127.0.0.1:8003"
  );
}

export function getAiServiceBaseUrl(): string {
  return trimSlash(
    publicSetting("NEXT_PUBLIC_AI_SERVICE_URL")?.trim() ||
      publicSetting("NEXT_PUBLIC_CPEDGE_URL")?.trim() ||
      "http://127.0.0.1:8006"
  );
}

export function getApiKeysServiceBaseUrl(): string {
  return trimSlash(
    publicSetting("NEXT_PUBLIC_API_KEYS_SERVICE_URL")?.trim() ||
      publicSetting("NEXT_PUBLIC_CPEDGE_URL")?.trim() ||
      "http://127.0.0.1:8007"
  );
}

export function getHypermeshRouterBaseUrl(): string {
  const configured = publicSetting("NEXT_PUBLIC_HYPERMESH_GATEWAY_URL")?.trim();
  if (!configured) throw new Error("IR router is not configured.");
  return trimSlash(configured);
}
