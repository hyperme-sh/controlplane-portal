/** Browser calls use the public edge unless an explicit service URL is configured. */

function trimSlash(url: string): string {
  return url.replace(/\/$/, "");
}

export function getUserServiceBaseUrl(): string {
  return trimSlash(
    process.env.NEXT_PUBLIC_USER_SERVICE_URL?.trim() ||
      process.env.NEXT_PUBLIC_CPEDGE_URL?.trim() ||
      "http://127.0.0.1:8002"
  );
}

export function getAclServiceBaseUrl(): string {
  return trimSlash(
    process.env.NEXT_PUBLIC_ACL_SERVICE_URL?.trim() ||
      process.env.NEXT_PUBLIC_CPEDGE_URL?.trim() ||
      "http://127.0.0.1:8004"
  );
}

export function getMarketplaceServiceBaseUrl(): string {
  return trimSlash(
    process.env.NEXT_PUBLIC_MARKETPLACE_SERVICE_URL?.trim() ||
      process.env.NEXT_PUBLIC_CPEDGE_URL?.trim() ||
      "http://127.0.0.1:8005"
  );
}

export function getPaymentServiceBaseUrl(): string {
  return trimSlash(
    process.env.NEXT_PUBLIC_PAYMENT_SERVICE_URL?.trim() ||
      process.env.NEXT_PUBLIC_CPEDGE_URL?.trim() ||
      "http://127.0.0.1:8003"
  );
}

/** Optional Stripe.js publishable key. Secret/webhook keys stay on payment-service. */
export function getStripePublishableKey(): string {
  return (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "").trim();
}

export function getAiServiceBaseUrl(): string {
  return trimSlash(
    process.env.NEXT_PUBLIC_AI_SERVICE_URL?.trim() ||
      process.env.NEXT_PUBLIC_CPEDGE_URL?.trim() ||
      "http://127.0.0.1:8006"
  );
}

export function getApiKeysServiceBaseUrl(): string {
  return trimSlash(
    process.env.NEXT_PUBLIC_API_KEYS_SERVICE_URL?.trim() ||
      process.env.NEXT_PUBLIC_CPEDGE_URL?.trim() ||
      "http://127.0.0.1:8007"
  );
}

export function getHypermeshRouterBaseUrl(): string {
  return trimSlash(
    process.env.NEXT_PUBLIC_HYPERMESH_GATEWAY_URL ?? "http://127.0.0.1:8011"
  );
}
