export const serviceNames = ["gateway", "user", "acl", "marketplace", "payment", "ai", "api-keys", "router"] as const;
export type ServiceName = typeof serviceNames[number];
type Outcome = "missing-address" | "no-response" | "responded";
const previous = new Map<ServiceName, string>();

export function reportConnectivity(service: ServiceName, outcome: Outcome, status?: number) {
  const state = JSON.stringify([outcome, status]);
  if (previous.get(service) === state) return;
  previous.set(service, state);
  const event = { service, outcome, status };
  console.info("portal.service-connectivity", event);
  if (typeof window !== "undefined" && navigator.sendBeacon) {
    try {
      navigator.sendBeacon("/api/diagnostics/connectivity",
        new Blob([JSON.stringify(event)], { type: "application/json" }));
    } catch {
      // Browser policy can disable beacons. Keep the local diagnostic.
    }
  }
}

export async function serviceFetch(service: ServiceName, input: RequestInfo | URL, init?: RequestInit) {
  let response: Response;
  try {
    response = await fetch(input, init);
  } catch (error) {
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    if (!signal?.aborted) reportConnectivity(service, "no-response");
    throw error;
  }
  reportConnectivity(service, "responded", response.status);
  return response;
}
