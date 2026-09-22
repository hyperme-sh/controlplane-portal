import { startProviderAuth } from "@/lib/start-provider-auth";

export const dynamic = "force-dynamic";

/** New account. prompt=create opens registration instead of the sign-in form. */
export function GET(request: Request) {
  return startProviderAuth(request, { prompt: "create" });
}
