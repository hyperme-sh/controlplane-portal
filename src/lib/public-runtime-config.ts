/** Only these already-public settings may cross the server/browser boundary. */
export const PUBLIC_CONFIG_KEYS = [
  "NEXT_PUBLIC_CONDUCTOR_USAGE_ENABLED", "NEXT_PUBLIC_CONDUCTOR_PREVIEW_ENABLED", "NEXT_PUBLIC_CONDUCTOR_DRAFT_ENABLED", "NEXT_PUBLIC_CONDUCTOR_READ_ENABLED", "NEXT_PUBLIC_CONDUCTOR_RELOAD_ENABLED",
  "NEXT_PUBLIC_PORTAL_RELEASE_VERSION", "NEXT_PUBLIC_PORTAL_RELEASE_COLOR",
  "NEXT_PUBLIC_PORTAL_SESSION_MEASUREMENTS_ENABLED", "NEXT_PUBLIC_ACCOUNT_CLOSURE_ENABLED", "NEXT_PUBLIC_AUTH_SCOPES_REQUIRED", "NEXT_PUBLIC_LOGIN_TENANT_ID", "NEXT_PUBLIC_PORTAL_BRAND", "NEXT_PUBLIC_TENANT_PICKER",
  "NEXT_PUBLIC_PORTAL_INSTALL_MODE", "NEXT_PUBLIC_VERIFICATION_ENABLED",
  "NEXT_PUBLIC_CPEDGE_URL", "NEXT_PUBLIC_KEYCLOAK_ISSUER", "NEXT_PUBLIC_SSO_PROVIDERS",
  "NEXT_PUBLIC_USER_SERVICE_URL", "NEXT_PUBLIC_ACL_SERVICE_URL",
  "NEXT_PUBLIC_MARKETPLACE_SERVICE_URL", "NEXT_PUBLIC_PAYMENT_SERVICE_URL",
  "NEXT_PUBLIC_AI_SERVICE_URL", "NEXT_PUBLIC_API_KEYS_SERVICE_URL",
  "NEXT_PUBLIC_HYPERMESH_GATEWAY_URL", "NEXT_PUBLIC_HYPERMESH_CHAT_URL",
  "NEXT_PUBLIC_HYPERMESH_MODEL_UPLOAD_ORIGIN",
  "NEXT_PUBLIC_HYPERMESH_CHECKOUT_BUYER_USE",
] as const;
export type PublicConfigKey = (typeof PUBLIC_CONFIG_KEYS)[number];
export const PUBLIC_CONFIG_ELEMENT_ID = "portal-public-config";

export function serverPublicConfig(): Partial<Record<PublicConfigKey, string>> {
  const result: Partial<Record<PublicConfigKey, string>> = {};
  for (const key of PUBLIC_CONFIG_KEYS) {
    // Computed access deliberately avoids Next's build-time NEXT_PUBLIC inlining.
    const value = process.env[key];
    if (value !== undefined) result[key] = value;
  }
  return result;
}

export function serializePublicConfig(): string {
  return JSON.stringify(serverPublicConfig()).replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export function publicSetting(key: PublicConfigKey): string | undefined {
  if (typeof document !== "undefined") {
    const element = document.getElementById(PUBLIC_CONFIG_ELEMENT_ID);
    if (element) {
      // Presence is authoritative, including an intentionally absent/empty key.
      const config: unknown = JSON.parse(element.textContent || "{}");
      if (!config || typeof config !== "object" || Array.isArray(config)) return undefined;
      const value = (config as Record<string, unknown>)[key];
      return typeof value === "string" ? value : undefined;
    }
  }
  // Server rendering and isolated tests use the same runtime variable names.
  return process.env[key];
}

export function usesInternalQuota(): boolean {
  return publicSetting("NEXT_PUBLIC_PORTAL_INSTALL_MODE") === "internal";
}

export function usesHostedBuyerCheckout(): boolean {
  return !usesInternalQuota() && publicSetting("NEXT_PUBLIC_HYPERMESH_CHECKOUT_BUYER_USE") === "true";
}
