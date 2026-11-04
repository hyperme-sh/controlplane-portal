import { enrollmentAuthUrl } from "@/lib/enrollment-auth";

/** Read the enrollment target from the deployed control plane. */
export async function getMarketplaceTenantId(): Promise<string> {
  const response = await fetch(enrollmentAuthUrl("/enrollment/marketplace"));
  if (!response.ok) throw new Error("Marketplace enrollment is unavailable.");
  const body = await response.json();
  if (typeof body.tenant_id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.tenant_id)) {
    throw new Error("Marketplace enrollment configuration is invalid.");
  }
  return body.tenant_id;
}
