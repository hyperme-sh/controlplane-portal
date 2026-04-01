/**
 * Browser-side Keycloak client_credentials (dev/M2M testing only; secrets in the
 * browser are not suitable for production).
 */

export async function fetchClientCredentialsToken(
  clientId: string,
  clientSecret: string
): Promise<string> {
  const issuer = process.env.NEXT_PUBLIC_KEYCLOAK_ISSUER?.replace(/\/$/, "");
  if (!issuer) {
    throw new Error(
      "NEXT_PUBLIC_KEYCLOAK_ISSUER is not set (realm issuer URL, e.g. http://localhost:8080/realms/controlplane)"
    );
  }
  const url = `${issuer}/protocol/openid-connect/token`;
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: clientId,
    client_secret: clientSecret,
  });
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!r.ok) {
    const t = await r.text();
    throw new Error(t || `Token request failed: ${r.status}`);
  }
  const j = (await r.json()) as { access_token?: string };
  if (!j.access_token) throw new Error("No access_token in response");
  return j.access_token;
}
