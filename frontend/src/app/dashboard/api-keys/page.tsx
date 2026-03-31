"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { canManageApiKeys, useAccountMe } from "@/hooks/use-account-me";

export default function ApiKeysPage() {
  const { data: me, isLoading } = useAccountMe();
  const router = useRouter();
  const allowed = canManageApiKeys(me?.role?.name);

  useEffect(() => {
    if (isLoading) return;
    if (!allowed) router.replace("/dashboard");
  }, [allowed, isLoading, router]);

  if (!allowed && !isLoading) {
    return null;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">API keys</h1>
        <p className="text-muted-foreground text-sm">
          Manage tenant API keys via the api-keys service (gateway{" "}
          <code className="text-xs">X-Api-Key</code> flow).
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Console transport</CardTitle>
          <CardDescription>
            Use <strong>Sign in</strong> (OIDC) for normal use. For automation,
            switch to API key mode on the login page and set tenant + key.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-muted-foreground text-sm">
          Programmatic CRUD for keys is served by{" "}
          <code className="text-xs">api-keys-service</code> through the
          gateway; wire those endpoints here when exposed in the aggregated
          OpenAPI spec.
        </CardContent>
      </Card>
    </div>
  );
}
