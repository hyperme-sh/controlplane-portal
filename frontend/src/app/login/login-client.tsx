"use client";

import { signIn } from "next-auth/react";
import { useState } from "react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { useAuthTransport } from "@/lib/auth-transport-context";
import { fetchClientCredentialsToken } from "@/lib/m2m-token";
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
  const { mode, apiKey, setMode, setApiKey, setM2mAccessToken } =
    useAuthTransport();
  const [localKey, setLocalKey] = useState(apiKey ?? "");
  const [m2mId, setM2mId] = useState("");
  const [m2mSecret, setM2mSecret] = useState("");
  const [m2mErr, setM2mErr] = useState<string | null>(null);
  const [m2mLoading, setM2mLoading] = useState(false);
  const ssoBrokers = ssoBrokersFromEnv();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Control plane</CardTitle>
          <CardDescription>
            Sign in with Keycloak (OIDC + PKCE), an IdP broker (Microsoft Entra,
            GitHub, Google), an API key, or OAuth2 client credentials for M2M
            agents (dev/testing). Hypermesh / Hyperme.sh uses this Keycloak
            sign-in plus org invite and groups. There is no second Hypermesh IdP.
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

          <div className="flex items-center gap-2 text-sm">
            <Separator className="flex-1" />
            <span className="text-muted-foreground shrink-0">or</span>
            <Separator className="flex-1" />
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="font-medium">API key mode</p>
                <p className="text-muted-foreground text-xs">
                  Sends <code>X-Api-Key</code> + <code>X-Tenant-ID</code>.
                </p>
              </div>
              <Switch
                checked={mode === "api_key"}
                onCheckedChange={(c) => setMode(c ? "api_key" : "oidc")}
              />
            </div>
            {mode === "api_key" ? (
              <div className="space-y-2">
                <Label htmlFor="api-key">API key</Label>
                <Input
                  id="api-key"
                  type="password"
                  autoComplete="off"
                  placeholder="prefix.secret"
                  value={localKey}
                  onChange={(e) => setLocalKey(e.target.value)}
                />
                <Button
                  type="button"
                  className="w-full"
                  variant="secondary"
                  onClick={() => {
                    setApiKey(localKey.trim() || null);
                    window.location.href = "/dashboard";
                  }}
                >
                  Continue with API key
                </Button>
              </div>
            ) : null}
          </div>

          <div className="flex items-center gap-2 text-sm">
            <Separator className="flex-1" />
            <span className="text-muted-foreground shrink-0">or</span>
            <Separator className="flex-1" />
          </div>

          <div className="space-y-3">
            <p className="font-medium">OAuth2 client credentials (M2M)</p>
            <p className="text-muted-foreground text-xs">
              Uses <code>NEXT_PUBLIC_KEYCLOAK_ISSUER</code> token endpoint;
              stores access token in sessionStorage only.
            </p>
            <div className="space-y-2">
              <Label htmlFor="m2m-id">Client ID</Label>
              <Input
                id="m2m-id"
                autoComplete="off"
                value={m2mId}
                onChange={(e) => setM2mId(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="m2m-sec">Client secret</Label>
              <Input
                id="m2m-sec"
                type="password"
                autoComplete="off"
                value={m2mSecret}
                onChange={(e) => setM2mSecret(e.target.value)}
              />
            </div>
            {m2mErr ? (
              <p className="text-xs text-destructive">{m2mErr}</p>
            ) : null}
            <Button
              type="button"
              className="w-full"
              variant="secondary"
              disabled={m2mLoading}
              onClick={() => {
                setM2mErr(null);
                setM2mLoading(true);
                void (async () => {
                  try {
                    setMode("client_credentials");
                    const token = await fetchClientCredentialsToken(
                      m2mId.trim(),
                      m2mSecret.trim()
                    );
                    setM2mAccessToken(token);
                    window.location.href = "/dashboard";
                  } catch (e) {
                    setM2mErr(e instanceof Error ? e.message : String(e));
                  } finally {
                    setM2mLoading(false);
                  }
                })();
              }}
            >
              {m2mLoading ? "Requesting token…" : "Continue with M2M token"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
