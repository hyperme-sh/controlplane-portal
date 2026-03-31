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

export function LoginClient() {
  const { mode, apiKey, setMode, setApiKey } = useAuthTransport();
  const [localKey, setLocalKey] = useState(apiKey ?? "");

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Control plane</CardTitle>
          <CardDescription>
            Sign in with Keycloak (OIDC + PKCE) or use an API key for admin
            tooling.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form
            action={async () => {
              await signIn("keycloak", { redirectTo: "/dashboard" });
            }}
          >
            <Button type="submit" className="w-full">
              Sign in with Keycloak
            </Button>
          </form>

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
                  Sends <code>X-Api-Key</code> + <code>X-Tenant-ID</code>{" "}
                  (session only; do not use on shared machines).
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
        </CardContent>
      </Card>
    </main>
  );
}
