import { signIn } from "@/auth";

export const dynamic = "force-dynamic";

// A fixed destination prevents redirect injection. Always call the provider:
// normal /login intentionally shortcuts an existing session and cannot step up.
export async function GET() {
  await signIn("keycloak", { redirectTo: "/dashboard/hypermesh/host/payouts" }, {
    prompt: "login", max_age: "0", acr_values: "2",
  });
}
