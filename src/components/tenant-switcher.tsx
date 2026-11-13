"use client";

import { TenantLoginPicker } from "./tenant-login-picker";
import { publicSetting } from "@/lib/public-runtime-config";
import { CurrentScopeSelector } from "./configured-scope-sync";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  subdomainLabelToFqdn,
  useCreateTenant,
  useHostMainDomain,
  useTenantsList,
  type TenantRow,
} from "@/hooks/use-tenants";
import { useTenant } from "@/lib/tenant-context";

function tenantLabel(t: TenantRow): string {
  return t.name || t.subdomain || t.id || "Tenant";
}

export function TenantSwitcher() {
  const picker = publicSetting("NEXT_PUBLIC_TENANT_PICKER");
  if (picker !== undefined) return <>
    {picker === "true" && publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") === "true" && <TenantLoginPicker />}
    <CurrentScopeSelector />
  </>;
  return <LegacyTenantSwitcher />;
}

function LegacyTenantSwitcher() {
  const { tenantId, setTenantId } = useTenant();
  const queryClient = useQueryClient();
  const { data, isLoading, isError, isFetching } = useTenantsList();
  const [createOpen, setCreateOpen] = useState(false);
  const configured = publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") === "true";

  const tenants = (data?.tenants ?? []).filter(
    (t): t is TenantRow & { id: string } => Boolean(t.id)
  );
  const selectedInList = tenants.some((t) => t.id === tenantId);

  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">Tenant</span>
      <Select
        value={tenantId}
        onValueChange={(v) => {
          setTenantId(v);
          void queryClient.invalidateQueries();
        }}
      >
        <SelectTrigger
          className="w-[220px]"
          disabled={isLoading}
          aria-label="Current tenant"
        >
          <SelectValue placeholder={isLoading ? "Loading…" : "Select…"}>
            {tenantId ? (tenants.find(t => t.id === tenantId)?.name ?? (configured ? (isFetching ? "Checking tenant access…" : "Tenant access unavailable") : tenantId)) : (isLoading ? "Loading…" : "Select…")}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {tenantId && !selectedInList && !configured && (
            <SelectItem value={tenantId}>{tenantId}</SelectItem>
          )}
          {tenants.map((t) => (
            <SelectItem key={t.id} value={t.id} data-tenant-id={t.id}>
              {tenantLabel(t)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!configured && <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setCreateOpen(true)}
      >
        New
      </Button>}
      <CurrentScopeSelector />
      {isError && (
        <span className="text-destructive text-xs">Could not load tenants</span>
      )}
      {!isLoading && !isFetching && !isError && tenants.length === 0 && (
        <span className="text-muted-foreground text-xs">No tenants</span>
      )}
      {createOpen && !configured && (
        <CreateTenantModal
          onClose={() => setCreateOpen(false)}
          onCreated={(id) => {
            setTenantId(id);
            void queryClient.invalidateQueries();
            setCreateOpen(false);
          }}
        />
      )}
    </div>
  );
}

function CreateTenantModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const createTenant = useCreateTenant();
  const { data: hostMainDomain = "fsrapp.com" } = useHostMainDomain(true);
  const [name, setName] = useState("");
  const [subdomain, setSubdomain] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [adminPassword, setAdminPassword] = useState("");

  const canSubmit =
    Boolean(name.trim() || subdomain.trim()) &&
    Boolean(adminEmail.trim()) &&
    Boolean(firstName.trim()) &&
    Boolean(lastName.trim());

  async function onSubmit() {
    const label = (subdomain.trim() || name.trim()).toLowerCase();
    const fqdn = subdomainLabelToFqdn(label, hostMainDomain);
    const created = await createTenant.mutateAsync({
      name: name.trim() || label,
      subdomain: fqdn,
      admin_email: adminEmail.trim(),
      admin_password: adminPassword.trim() || null,
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      gender: "prefer_not_to_say",
    });
    onCreated(created.id);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal
      aria-labelledby="create-tenant-title"
    >
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle id="create-tenant-title" className="text-base">
            Create tenant
          </CardTitle>
          <Button variant="ghost" size="sm" onClick={onClose}>
            ✕
          </Button>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            <div>
              <Label htmlFor="tenant-name">Name</Label>
              <Input
                id="tenant-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="tenant-subdomain">Subdomain</Label>
              <div className="flex items-center gap-1">
                <Input
                  id="tenant-subdomain"
                  value={subdomain}
                  onChange={(e) => setSubdomain(e.target.value)}
                  placeholder="acme"
                />
                <span className="text-muted-foreground shrink-0 text-xs">
                  .{hostMainDomain}
                </span>
              </div>
            </div>
            <div>
              <Label htmlFor="tenant-admin-email">Admin email</Label>
              <Input
                id="tenant-admin-email"
                type="email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="tenant-first-name">First name</Label>
                <Input
                  id="tenant-first-name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="tenant-last-name">Last name</Label>
                <Input
                  id="tenant-last-name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                />
              </div>
            </div>
            <div>
              <Label htmlFor="tenant-admin-password">
                Admin password (optional)
              </Label>
              <Input
                id="tenant-admin-password"
                type="password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={!canSubmit || createTenant.isPending}
                onClick={() => void onSubmit()}
              >
                Create
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
