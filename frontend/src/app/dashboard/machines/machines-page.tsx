"use client";

import { useState } from "react";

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
  const [siteId, setSiteId] = useState("");
  const [name, setName] = useState("");
  const [issued, setIssued] = useState<IssuedToken | null>(null);
  const [rows, setRows] = useState<ListedToken[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function refresh() {
    const list = await hypermeshFetch<ListedToken[]>("/api/v1/hypermesh/site-tokens");
    setRows(list);
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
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
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Machine registration failed.");
    } finally {
      setSaving(false);
    }
  }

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
            <p>Copy this now. It is not shown again.</p>
            <p className="break-all font-mono">{issued.token}</p>
          </CardContent>
        </Card>
      )}
      {rows && rows.length > 0 && (
        <ul className="space-y-1 text-sm">
          {rows.map((row) => (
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
