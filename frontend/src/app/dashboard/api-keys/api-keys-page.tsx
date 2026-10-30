"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useApiKeysList,
  useCreateApiKey,
  useRevokeApiKey,
} from "@/hooks/use-api-keys";

type PortalMintPurpose = "renter" | "service";

export function ApiKeysPage() {
  const { data: keys, isLoading } = useApiKeysList();
  const create = useCreateApiKey();
  const revoke = useRevokeApiKey();
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState("");
  const [purpose, setPurpose] = useState<PortalMintPurpose>("renter");
  const [lastSecret, setLastSecret] = useState<string | null>(null);

  const list = Array.isArray(keys) ? keys : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">API keys</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Tenant-scoped keys (api-keys-service). Secret shown once on create.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Create key</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 max-w-md">
          <div>
            <Label htmlFor="kn">Name</Label>
            <Input id="kn" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="ks">Scopes (comma-separated)</Label>
            <Input
              id="ks"
              value={scopes}
              onChange={(e) => setScopes(e.target.value)}
              placeholder="read, write"
            />
          </div>
          <div>
            <Label htmlFor="kp">Purpose</Label>
            <select
              id="kp"
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
              value={purpose}
              onChange={(e) => {
                const next = e.target.value;
                if (next === "renter" || next === "service") {
                  setPurpose(next);
                }
              }}
            >
              <option value="renter">renter</option>
              <option value="service">service</option>
            </select>
            <p className="mt-1 text-xs text-muted-foreground">
              Open products (TURN) need purpose=service.
            </p>
          </div>
          <Button
            type="button"
            disabled={create.isPending}
            onClick={async () => {
              const sc = scopes
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean);
              const res = await create.mutateAsync({
                name: name || null,
                scopes: sc.length ? sc : undefined,
                purpose,
              });
              const raw = res as { api_key?: string; secret_plaintext?: string };
              setLastSecret(raw.api_key ?? raw.secret_plaintext ?? null);
            }}
          >
            Create
          </Button>
          {lastSecret && (
            <p className="break-all rounded-md border border-amber-500/50 bg-amber-500/10 p-2 text-xs">
              Copy now: {lastSecret}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Keys</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (
            <ul className="space-y-2">
              {list.map((k) => (
                <li
                  key={k.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 text-sm"
                >
                  <div>
                    <span className="font-medium">{k.name ?? k.key_prefix}</span>
                    <span className="ml-2 text-muted-foreground">
                      {k.key_prefix}…
                    </span>
                    {k.purpose && (
                      <span className="ml-2 text-muted-foreground">
                        {k.purpose}
                      </span>
                    )}
                    {k.revoked_at && (
                      <span className="ml-2 text-destructive">revoked</span>
                    )}
                  </div>
                  {!k.revoked_at && (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={revoke.isPending}
                      onClick={() => revoke.mutate(k.id)}
                    >
                      Revoke
                    </Button>
                  )}
                </li>
              ))}
              {list.length === 0 && (
                <p className="text-sm text-muted-foreground">No API keys yet.</p>
              )}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
