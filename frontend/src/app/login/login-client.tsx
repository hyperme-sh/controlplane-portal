"use client";

import Link from "next/link";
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

const ENROLL_HREF = "/dashboard/hypermesh/enroll";
const MACHINE_ACCESS_HREF =
  "https://github.com/FyberLabs/panopticon/blob/main/docs/phase3-auth-flows.md";

function startSignIn(identityProviderHint?: string) {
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
          <CardTitle>Sign in</CardTitle>
          <CardDescription>
            Sign in to open your Hypermesh desk — catalog, leases, and host
            tools.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form
            action={async () => {
              await startSignIn();
            }}
          >
            <Button type="submit" className="w-full">
              Sign in
            </Button>
          </form>

          {/* Brokers are extra choices only. The unlabeled Sign in above is local
              username/password (PKCE, no hint). */}

          {ssoBrokers.length > 0 ? (
            <div className="space-y-2">
              {ssoBrokers.map((broker) => (
                <Button
                  key={broker.alias}
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    void startSignIn(broker.alias);
                  }}
                >
                  Sign in with {broker.label}
                </Button>
              ))}
            </div>
          ) : null}

          <div className="space-y-2 text-center">
            <p>
              <Link
                href={ENROLL_HREF}
                className="text-sm text-muted-foreground underline-offset-4 hover:underline"
              >
                New here? Get started
              </Link>
            </p>
            <p>
              <a
                href={MACHINE_ACCESS_HREF}
                className="text-xs text-muted-foreground underline-offset-4 hover:underline"
              >
                API / machine access
              </a>
            </p>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
