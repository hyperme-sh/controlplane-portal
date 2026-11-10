"use client";

import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAccountMe } from "@/hooks/use-account-me";
import {
  useAppConfiguration,
  useSetPreferredModel,
} from "@/hooks/use-app-configuration";
import { useTenantsList, type TenantRow } from "@/hooks/use-tenants";
import { useAuthTransport } from "@/lib/auth-transport-context";
import {
  keycloakAccountUrls,
  keycloakIssuerFromEnv,
} from "@/lib/keycloak-account";
import { useTenant } from "@/lib/tenant-context";
import { publicSetting } from "@/lib/public-runtime-config";
import { portalFetchStatus } from "@/lib/portal-fetch";

function authModeLabel(_mode: string): string {
  return "OIDC (Keycloak)";
}

function tenantLabel(t: TenantRow | null | undefined): string | null {
  if (!t) return null;
  return t.name || t.subdomain || t.id || null;
}

function preferenceEntries(
  prefs: Record<string, unknown> | null | undefined
): [string, string][] {
  if (!prefs) return [];
  return Object.entries(prefs).map(([key, value]) => [
    key,
    value == null ? "—" : typeof value === "string" ? value : JSON.stringify(value),
  ]);
}

function FieldRow({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="grid gap-1 sm:grid-cols-[11rem_1fr] sm:items-baseline">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium break-all">{value}</dd>
    </div>
  );
}

export function SettingsPage() {
  const { tenantId } = useTenant();
  const legacyPreferencesAvailable = publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") !== "true";
  const { mode } = useAuthTransport();
  const account = useAccountMe();
  const config = useAppConfiguration();
  const tenants = useTenantsList();
  const setPreferredModel = useSetPreferredModel();

  const tenantFromList = (tenants.data?.tenants ?? []).find(
    (t) => t.id === tenantId
  );
  const configTenant = config.data?.current_tenant ?? null;
  const resolvedTenantName =
    tenantLabel(tenantFromList) ?? tenantLabel(configTenant);

  const prefs = config.data?.user_preferences?.preferences ?? null;
  const storedModel =
    prefs && typeof prefs.model_name === "string" ? prefs.model_name : "";

  const [modelName, setModelName] = useState(storedModel);
  useEffect(() => {
    setModelName(storedModel);
  }, [storedModel]);

  const keycloakUrls = keycloakAccountUrls(keycloakIssuerFromEnv());
  const showKeycloakLinks = true;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Operator session, signed-in account, and platform configuration the
          control-plane edge already exposes. Tenant switching stays in the header.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Session</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="space-y-2 text-sm">
            <FieldRow label="Auth mode" value={authModeLabel(mode)} />
            <FieldRow
              label="Console tenant"
              value={
                tenantId ? (
                  resolvedTenantName && resolvedTenantName !== tenantId ? (
                    <>
                      {resolvedTenantName}{" "}
                      <span className="font-normal text-muted-foreground">
                        ({tenantId})
                      </span>
                    </>
                  ) : (
                    tenantId
                  )
                ) : (
                  "No tenant selected"
                )
              }
            />
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Account</CardTitle>
        </CardHeader>
        <CardContent>
          {account.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : account.isError ? (
            <p className="text-sm text-destructive">
              {portalFetchStatus(account.error) === 404
                ? "No tenant profile is available in this scope."
                : "Account details could not be loaded."}
            </p>
          ) : !account.isFetched && !account.data ? (
            <p className="text-sm text-muted-foreground">
              Account details are unavailable for this auth session.
            </p>
          ) : account.data ? (
            <dl className="space-y-2 text-sm">
              <FieldRow label="Name" value={`${account.data.first_name} ${account.data.last_name}`.trim() || "—"} />
              <FieldRow label="Email" value={account.data.email} />
              <FieldRow
                label="Role"
                value={account.data.role?.name ?? account.data.role_id ?? "—"}
              />
              <FieldRow label="Account id" value={account.data.id} />
              <FieldRow
                label="Active"
                value={account.data.is_active ? "Yes" : "No"}
              />
              <FieldRow
                label="Keycloak subject"
                value={account.data.keycloak_sub ?? "—"}
              />
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">
              No account payload returned.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Platform</CardTitle>
        </CardHeader>
        <CardContent>
          {config.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : config.isError ? (
            <p className="text-sm text-destructive">
              Could not load app_configuration.
            </p>
          ) : !config.data ? (
            <p className="text-sm text-muted-foreground">
              No app configuration available.
            </p>
          ) : (
            <dl className="space-y-2 text-sm">
              <FieldRow
                label="Host main domain"
                value={config.data.host_main_domain || "—"}
              />
              <FieldRow
                label="Environment"
                value={config.data.environment || "—"}
              />
              <FieldRow
                label="Multi-tenant"
                value={
                  config.data.is_multi_tenant_enabled
                    ? `Yes (${config.data.multi_tenancy_strategy})`
                    : "No"
                }
              />
              <FieldRow
                label="Logged in (API)"
                value={config.data.is_user_logged_in ? "Yes" : "No"}
              />
              <FieldRow
                label="API current tenant"
                value={
                  configTenant
                    ? `${tenantLabel(configTenant) ?? "Tenant"} (${configTenant.id ?? "—"})`
                    : "None"
                }
              />
              <FieldRow
                label="SSO providers"
                value={
                  (config.data.enabled_sso_providers ?? []).length > 0
                    ? (config.data.enabled_sso_providers ?? []).join(", ")
                    : "None configured"
                }
              />
              <FieldRow
                label="Branding"
                value={config.data.branding?.app_name || "—"}
              />
            </dl>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Identity (Keycloak)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {!showKeycloakLinks ? (
            <p className="text-muted-foreground">
              Keycloak account and MFA apply to OIDC sessions. Current mode is{" "}
              {authModeLabel(mode)}.
            </p>
          ) : !keycloakUrls ? (
            <p className="text-muted-foreground">
              Keycloak issuer is not configured.
            </p>
          ) : (
            <>
              <p className="text-muted-foreground">
                Password, email, OTP, and WebAuthn are managed in the Keycloak
                account console. MFA is optional in the imported realm.
              </p>
              <div className="flex flex-wrap gap-3">
                <a
                  href={keycloakUrls.account}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline hover:text-primary/80"
                >
                  Keycloak account
                </a>
                <a
                  href={keycloakUrls.mfa}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline hover:text-primary/80"
                >
                  MFA / signing-in
                </a>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Preferences</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!legacyPreferencesAvailable ? <p className="text-sm text-muted-foreground">Model preferences are unavailable in this console.</p> : <>
          {config.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : config.isError ? (
            <p className="text-sm text-destructive">
              Could not load preferences from app_configuration.
            </p>
          ) : preferenceEntries(prefs).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No saved preferences yet. The control-plane edge stores them on
              user_preferences; the only write the API exposes is preferred AI
              model.
            </p>
          ) : (
            <dl className="space-y-2 text-sm">
              {preferenceEntries(prefs).map(([key, value]) => (
                <FieldRow key={key} label={key} value={value} />
              ))}
            </dl>
          )}

          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void setPreferredModel.mutateAsync(modelName);
            }}
          >
            <div>
              <Label htmlFor="preferred-model">Preferred AI model</Label>
              <Input
                id="preferred-model"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                placeholder="gpt-4o-mini"
                autoComplete="off"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Saved with PUT /api/v1/ai/set_model_preference/{"{model_name}"}.
              </p>
            </div>
            <Button
              type="submit"
              disabled={!modelName.trim() || setPreferredModel.isPending}
            >
              Save preferred model
            </Button>
          </form>
          </>}
        </CardContent>
      </Card>
    </div>
  );
}
