"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useTenant } from "@/lib/tenant-context";
import { useEdgeQueryEnabled } from "@/hooks/use-query-enabled";
import { useTenantSession } from "@/components/tenant-session-context";
import { useSelectedKeyScope } from "@/components/configured-scope-sync";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { hypermeshFetch } from "@/lib/portal-fetch";

type IssuedToken = {
  id: string;
  site_id: string;
  name: string | null;
  token: string;
  credential_prefix: string | null;
};

type ListedToken = {
  id: string;
  site_id: string;
  name: string | null;
  credential_prefix: string | null;
  revoked_at: string | null;
};

export function MachinesPage() {
  const { tenantId } = useTenant();
  const { data: session } = useSession();
  const scope = useSelectedKeyScope();
  const enabled = useEdgeQueryEnabled();
  const { switching, switchError } = useTenantSession();
  const key = JSON.stringify([tenantId, session?.accountSubject, scope]);
  return <ScopedMachinesPage key={key} scopeKey={key} enabled={enabled && !switching && !switchError} />;
}

function ScopedMachinesPage({ scopeKey, enabled }: { scopeKey: string; enabled: boolean }) {
  const queryClient = useQueryClient();
  const [siteId, setSiteId] = useState("");
  const [name, setName] = useState("");
  const [issued, setIssued] = useState<IssuedToken | null>(null);
  const list = useQuery({
    queryKey: ["site-machine-credentials", scopeKey],
    enabled,
    queryFn: async () => {
      const rows = await hypermeshFetch<ListedToken[]>("/api/v1/hypermesh/site-tokens");
      // Store metadata only, even if an upstream response adds secret fields.
      return rows.map(({ id, site_id, name, credential_prefix, revoked_at }) =>
        ({ id, site_id, name, credential_prefix, revoked_at }));
    },
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!enabled || saving) return;
    setSaving(true);
    setError(null);
    try {
      const created = await hypermeshFetch<IssuedToken>("/api/v1/hypermesh/site-tokens", {
        method: "POST",
        body: JSON.stringify({
          site_id: siteId.trim(),
          name: name.trim() || null,
        }),
      });
      setIssued(created);
      setSiteId("");
      setName("");
      void queryClient.invalidateQueries({ queryKey: ["site-machine-credentials", scopeKey] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Machine registration failed.");
    } finally {
      setSaving(false);
    }
  }

  if (!enabled) return <p role="status">Select an available scope to manage machine credentials.</p>;

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Register a machine</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          A site machine uses its own token. The secret is shown once. It is
          not a renter key and not a host enroll token.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Site</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="space-y-3" onSubmit={(event) => void onSubmit(event)}>
            <div>
              <Label htmlFor="machine-site">Site id</Label>
              <Input
                id="machine-site"
                value={siteId}
                onChange={(event) => setSiteId(event.target.value)}
                placeholder="brewnix-lab"
                required
              />
            </div>
            <div>
              <Label htmlFor="machine-name">Name</Label>
              <Input
                id="machine-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <Button type="submit" disabled={saving}>
              {saving ? "Registering…" : "Register machine"}
            </Button>
            {error && <p className="text-sm text-destructive">{error}</p>}
          </form>
        </CardContent>
      </Card>
      {issued && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Token</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p role="status">Machine registered.</p>
            <p>Copy this now. It is not shown again.</p>
            <p className="break-all font-mono">{issued.token}</p>
          </CardContent>
        </Card>
      )}
      {list.isError ? <p role="alert">Credential metadata could not be loaded. <button type="button" onClick={() => void list.refetch()}>Retry credential list</button></p>
        : list.data === undefined ? <p role="status">Loading machine credentials…</p>
        : list.data.length === 0 ? <p>No machine credentials in this scope.</p> : (
        <ul className="space-y-1 text-sm">
          {list.data.map((row) => (
            <li key={row.id}>
              {row.site_id}
              {row.name ? ` · ${row.name}` : ""}
              {row.credential_prefix ? ` · ${row.credential_prefix}` : ""}
              {row.revoked_at ? " · revoked" : ""}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
