"use client";

import { signIn } from "next-auth/react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ssoBrokersFromEnv } from "@/lib/sso-providers";

function signInWithKeycloak(identityProviderHint?: string) {
  return signIn(
    "keycloak",
    { redirectTo: "/dashboard" },
    identityProviderHint
      ? { kc_idp_hint: identityProviderHint }
      : undefined
  );
}

export function LoginClient() {
  const ssoBrokers = ssoBrokersFromEnv();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Control plane</CardTitle>
          <CardDescription>
            Sign in with Keycloak (OIDC + PKCE) or an IdP broker (Microsoft
            Entra, GitHub, Google). After tenant select, the portal exchanges
            that session for a tenant-session JWT. Humans do not paste API keys
            or mint M2M JWTs in the browser. Hypermesh / Hyperme.sh uses this
            Keycloak sign-in plus org invite and groups. There is no second
            Hypermesh IdP.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form
            action={async () => {
              await signInWithKeycloak();
            }}
          >
            <Button type="submit" className="w-full">
              Sign in with Keycloak
            </Button>
          </form>

          {ssoBrokers.length > 0 ? (
            <div className="space-y-2">
              <p className="text-muted-foreground text-xs">
                SSO uses the same Keycloak PKCE client with{" "}
                <code>kc_idp_hint</code>. Brokers need real client IDs in the
                realm (see infra/keycloak/README.md).
              </p>
              {ssoBrokers.map((broker) => (
                <Button
                  key={broker.alias}
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    void signInWithKeycloak(broker.alias);
                  }}
                >
                  Sign in with {broker.label}
                </Button>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </main>
  );
}
