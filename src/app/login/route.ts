import { startProviderAuth } from "@/lib/start-provider-auth";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return startProviderAuth(request);
}
