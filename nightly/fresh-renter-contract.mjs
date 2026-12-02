export const portal = "https://portal.test.hyperme.sh";
export const edge = "https://api.test.hyperme.sh";
export const gateway = "https://chat.test.hyperme.sh";
export const issuer = "https://auth.test.hyperme.sh/realms/controlplane";
export const suite = "portal-fresh-renter-card";
export const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

export function requireSchedule(env, expectedSuite = suite) {
  requireValue(env.GITHUB_ACTIONS === "true"
    && env.GITHUB_EVENT_NAME === "schedule"
    && env.GITHUB_WORKFLOW_REF === "FyberLabs/infra/.github/workflows/nightly-integration.yml@refs/heads/main"
    && env.GITHUB_RUN_ATTEMPT === "1"
    && env.GITHUB_REPOSITORY === "hyperme-sh/controlplane-portal"
    && env.GITHUB_REF === "refs/heads/main"
    && env.NIGHTLY_SUITE === expectedSuite
    && !env.DEBUG && !env.PWDEBUG && !env.NODE_DEBUG,
  "Scheduled TEST batch context required");
}

export function readInputs(env, address) {
  requireValue(uuid.test(env.PORTAL_FRESH_RENTER_DEVICE_ID ?? ""), "Missing TEST lab device");
  requireValue(/^[a-z0-9][a-z0-9._-]{0,127}$/.test(env.PORTAL_FRESH_RENTER_CATALOG_ID ?? ""), "Missing TEST catalog model");
  requireValue(/^[a-f0-9]{40}$/.test(env.PORTAL_FRESH_RENTER_GATEWAY_REVISION ?? ""), "Missing admitted TEST Gateway revision");
  requireValue(address && typeof address === "object" && !Array.isArray(address)
    && Object.keys(address).length === 4
    && ["line1", "city", "state", "postal_code"].every(key =>
      typeof address[key] === "string" && address[key].trim() === address[key] && address[key].length > 0 && address[key].length <= 200)
    && /^[A-Z]{2}$/.test(address.state)
    && /^\d{5}$/.test(address.postal_code), "Missing synthetic US billing address");
  return {
    deviceId: env.PORTAL_FRESH_RENTER_DEVICE_ID,
    catalogId: env.PORTAL_FRESH_RENTER_CATALOG_ID,
    gatewayRevision: env.PORTAL_FRESH_RENTER_GATEWAY_REVISION,
    address,
  };
}

export function supportsTestModelCheckout(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)) return false;
  const normalize = value => typeof value === "string" ? value.replace(/\/$/, "") : null;
  const edgeUrl = normalize(config.NEXT_PUBLIC_CPEDGE_URL);
  const paymentUrl = normalize(config.NEXT_PUBLIC_PAYMENT_SERVICE_URL || edgeUrl);
  return config.NEXT_PUBLIC_AUTH_SCOPES_REQUIRED === "true"
    && config.NEXT_PUBLIC_PORTAL_INSTALL_MODE !== "internal"
    && config.NEXT_PUBLIC_HYPERMESH_CHECKOUT_BUYER_USE !== "true"
    && normalize(config.NEXT_PUBLIC_KEYCLOAK_ISSUER) === issuer
    && edgeUrl === edge && paymentUrl === edge;
}

export function freshScopeHeaders(tenant, exchange, now = Date.now) {
  let token;
  let renewAt = 0;
  return async () => {
    if (!token || now() >= renewAt) {
      const issued = await exchange();
      const expires = issued?.expires_in;
      requireValue(typeof issued?.access_token === "string" && issued.access_token.length > 0
        && Number.isFinite(expires) && expires > 0, "Invalid TEST renter scope renewal");
      token = issued.access_token;
      renewAt = now() + Math.max(0, expires * 1000 - 30_000);
    }
    return { Authorization: "Bearer " + token, "X-Tenant-ID": tenant };
  };
}

export function acceptsTestQuote(quote, billingId) {
  return uuid.test(billingId ?? "") && quote?.billing_record_id === billingId
    && quote.currency === "usd" && quote.status === "pending"
    && /^pk_test_[A-Za-z0-9]+$/.test(quote.publishable_key ?? "")
    && /^pi_[A-Za-z0-9]+$/.test(quote.payment_intent_id ?? "")
    && typeof quote.client_secret === "string"
    && quote.client_secret.startsWith(quote.payment_intent_id + "_secret_")
    && Number.isSafeInteger(quote.total_cents) && quote.total_cents > 0;
}

export function matchesLease(lease, leaseId, { deviceId, catalogId }) {
  return uuid.test(leaseId ?? "") && lease?.id === leaseId
    && lease.device_id === deviceId && lease.catalog_id === catalogId
    && lease.kind === "p2_loaded_model";
}

export function hasModelOutput(body) {
  return body?.object === "chat.completion" && Array.isArray(body.choices)
    && body.choices.some(choice => choice?.message?.role === "assistant"
      && typeof choice.message.content === "string" && choice.message.content.trim().length > 0
      && ["stop", "length"].includes(choice.finish_reason));
}

export function paidLease(row, leaseId, billingId) {
  return row?.id === leaseId && row.billing_record_id === billingId
    && row.status === "active" && row.payment_status === "paid" && row.payment_currency === "usd";
}

export function retryableAdmission(status, body) {
  return (status === 409 && body?.error?.code === "instance_not_ready" && body.error.retryable === true)
    || (status === 403 && body?.error?.code === "lease_not_owned");
}
