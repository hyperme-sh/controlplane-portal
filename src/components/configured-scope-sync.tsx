"use client";
import {experimentSessionUrl} from "@/lib/experiment-session-url";
import {nightlySessionUrl} from "@/lib/nightly-session-url";
import { serviceFetch } from "@/lib/service-connectivity";
import { usePortalAccountRetired } from "@/lib/portal-account-retirement";

import { publicSetting } from "@/lib/public-runtime-config";
import { loginContexts } from "@/lib/login-contexts";

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSession } from "next-auth/react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { TenantSessionProvider } from "@/components/tenant-session-context";
import { getGatewayBaseUrl, setGatewayAuthSnapshot } from "@/lib/edge-openapi";
import { certificationAccount, certificationScope, loadCertificationIntents, clearCertificationIntents } from "@/lib/operator/certification-intents";
import { getUserServiceBaseUrl } from "@/lib/service-urls";
import { useTenant, validTenantId } from "@/lib/tenant-context";

type Organization = { id: string; legal_name: string };
type Selection = { kind: "network" } | { kind: "organization"; organization_id: string };
type Options = { source: string; tenant: string; networkAdmin: boolean; networkId: string | null; organizations: Organization[] };
type Choice = { account: string; tenant: string; value: Selection };

function defaultScope(options: Options): Selection | null {
  if (options.networkAdmin) return { kind: "network" };
  const first = [...options.organizations].sort((a, b) => a.id.localeCompare(b.id))[0];
  return first ? { kind: "organization", organization_id: first.id } : null;
}

function allows(options: Options, selection: Selection) {
  return selection.kind === "network" ? options.networkAdmin :
    options.organizations.some(org => org.id === selection.organization_id);
}
const scopePreferenceKey = "spanopticon.current_authority_scope";

function restoreScope(account: string, options: Options): Choice | null {
  // Only the preference is saved. Credentials are freshly exchanged after
  // the owner service confirms that the account still has this scope.
  try {
    const saved = JSON.parse(sessionStorage.getItem(scopePreferenceKey) ?? "null");
    if (saved?.account !== account || saved?.tenant !== options.tenant) return null;
    const value: Selection | null = saved.value?.kind === "network" ? { kind: "network" } :
      saved.value?.kind === "organization" && validTenantId(saved.value.organization_id)
        ? { kind: "organization", organization_id: saved.value.organization_id } : null;
    if (value && allows(options, value)) return { account, tenant: options.tenant, value };
    sessionStorage.removeItem(scopePreferenceKey);
  } catch { /* Browser storage may be unavailable. */ }
  return null;
}

function storeScope(choice: Choice | null) {
  try {
    if (choice) sessionStorage.setItem(scopePreferenceKey, JSON.stringify(choice));
    else sessionStorage.removeItem(scopePreferenceKey);
  } catch { /* Scope selection still works without browser storage. */ }
}

const ScopeContext = createContext<{ options: Options | null; choice: Choice | null; identity: string; select: (value: Selection | null) => void; error: string | null; reload: () => void } | null>(null);

export function useConfiguredScopeSelection() {
  return useContext(ScopeContext) !== null;
}

export function useNetworkAdministrationAvailable() {
  return useContext(ScopeContext)?.options?.networkAdmin === true;
}

export function useSelectedNetworkAdministration() {
  const scope = useContext(ScopeContext);
  return scope?.options?.networkAdmin === true && scope.choice?.value.kind === "network";
}

export function useAuthorityScopeIdentity() {
  return useContext(ScopeContext)?.identity;
}

export function useSelectedKeyScope() {
  const scope = useContext(ScopeContext);
  const selected = scope?.choice?.value;
  return selected?.kind === "organization" ? selected.organization_id : selected?.kind;
}

export function useSelectedAdminNetwork() {
  const scope = useContext(ScopeContext);
  return scope?.options?.networkAdmin && scope.choice?.value.kind === "network"
    ? scope.options.networkId : null;
}

export function NetworkAdministrationScopeAction() {
  const scope = useContext(ScopeContext);
  if (!scope?.options?.networkAdmin || scope.choice?.value.kind === "network") return null;
  return <button type="button" className="rounded border px-3 py-2" onClick={() => scope.select({ kind: "network" })}>
    Use network administration scope
  </button>;
}

export function CurrentScopeSelector({ id = "current-authority-scope", name = "Current scope" }: { id?: string; name?: string } = {}) {
  const scope = useContext(ScopeContext);
  if (!scope) return null;
  const { options, choice, select, error } = scope;
  const value = choice?.value.kind === "network" ? "network" : choice?.value.organization_id ?? "";
  return <div className="flex items-center gap-2 text-sm">
    <label htmlFor={id}>Scope</label>
    <select id={id} aria-label={name} value={value} disabled={!options}
      onChange={event => { if (event.target.value) select(event.target.value === "network" ? { kind: "network" } : { kind: "organization", organization_id: event.target.value }); }}>
      <option value="" disabled>{options ? "No available scope" : "Loading scopes…"}</option>
      {options?.networkAdmin && <option value="network">Network administration</option>}
      {options?.organizations.map(org => <option key={org.id} value={org.id}>{org.legal_name}</option>)}
    </select>
    {options && !options.networkAdmin && options.organizations.length === 0 && <span>No organization access</span>}
    {error && <span role="status">{error}</span>}
    {(error || (options && !options.networkAdmin && options.organizations.length === 0)) && <button type="button" onClick={scope.reload}>Reload access</button>}
  </div>;
}

/** Use only authority discovered for the authenticated account and current tenant. */
export function ConfiguredScopeSync({ children }: { children?: ReactNode }) {
  const { data: session, status } = useSession();
  const retired = usePortalAccountRetired(session?.accountSubject);
  const loginTenantConfigured = validTenantId(publicSetting("NEXT_PUBLIC_LOGIN_TENANT_ID") ?? null);
  const source = loginTenantConfigured && !retired && status === "authenticated" && session?.authError !== "SignInRequired" ? session?.accessToken ?? null : null;
  const certificationAccountId = certificationAccount(session);
  const account = certificationAccountId ? `subject:${certificationAccountId}` : source;
  const { tenantId } = useTenant();
  useEffect(() => {
    if (status === "unauthenticated") { clearCertificationIntents(); return; }
    const scope = certificationScope(tenantId, certificationAccountId);
    if (status === "authenticated" && scope) loadCertificationIntents(scope);
  }, [status, tenantId, certificationAccountId]);
  const queries = useQueryClient();
  const [options, setOptions] = useState<Options | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [issued, setIssued] = useState<{ source: string; tenant: string; key: string; token: string; expires: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [discovery, setDiscovery] = useState(0);
  const lastRecovery = useRef(0);
  const currentOptions = options?.source === source && options?.tenant === tenantId ? options : null;
  const explicit = choice?.account === account && choice?.tenant === tenantId ? choice.value : null;
  const selection = currentOptions ? explicit && allows(currentOptions, explicit)
    ? explicit : defaultScope(currentOptions) : null;
  const currentChoice = selection && account && tenantId ? { account, tenant: tenantId, value: selection } : null;
  const scopeKey = selection ? JSON.stringify(selection) : null;
  const token = source && tenantId && scopeKey && issued?.source === source && issued.tenant === tenantId && issued.key === scopeKey && issued.expires > Date.now() ? issued.token : null;

  useEffect(() => {
    setOptions(null); setChoice(previous => previous?.account === account && previous.tenant === tenantId ? previous : null); setIssued(null); setError(null); lastRecovery.current = 0;
    if (!loginTenantConfigured) {
      setError("The sign-in tenant is not configured. Contact your administrator.");
      return;
    }
    if (!source || !tenantId) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const headers = { Authorization: `Bearer ${source}` };
        const contexts = await loginContexts(source, controller.signal, session?.nightly_run);
        if (contexts.status === 401 && !controller.signal.aborted) window.dispatchEvent(new Event("portal:reauthenticate"));
        if (!contexts.ok) throw new Error("Could not load current access");
        const body: unknown = await contexts.json();
        if (!body || typeof body !== "object" || !Array.isArray((body as { tenants?: unknown }).tenants)) throw new Error("Invalid access response");
        const context = (body as { tenants: { id: string; network_admin: boolean; network_id?: string }[] }).tenants.find(item => item.id === tenantId);
        if (!context || typeof context.network_admin !== "boolean") throw new Error("No access to the selected tenant");
        const organizations: Organization[] = [];
        if (!context.network_admin) {
          let offset = 0;
          let total = 0;
          const nightly = session?.nightly_run;
          let legacy = nightly !== undefined;
          do {
            const base = getUserServiceBaseUrl();
            const pageQuery = `limit=500&offset=${offset}`;
            const options = { headers, signal: controller.signal, cache: "no-store" as const };
            const nativeUrl = `${base}/api/v1/authority/organizations?tenant_id=${encodeURIComponent(tenantId)}&${pageQuery}`;
            const legacyUrl = nightlySessionUrl(`${base}/api/v1/organizations?${pageQuery}`, nightly);
            const legacyOptions = { ...options, headers: { ...headers, "X-Tenant-ID": tenantId } };
            let response = await serviceFetch("user", legacy ? legacyUrl : nativeUrl, legacy ? legacyOptions : options);
            // Existing User releases can still serve their original tenant-bound callers.
            if (!legacy && offset === 0 && response.status === 404) {
              legacy = true;
              response = await serviceFetch("user", legacyUrl, legacyOptions);
            }
            if (response.status === 401 && !controller.signal.aborted) window.dispatchEvent(new Event("portal:reauthenticate"));
            if (!response.ok) throw new Error("Could not load current organizations");
            const list: unknown = await response.json();
            const page = list && typeof list === "object" ? list as { items?: unknown; total?: unknown } : null;
            const items = page?.items;
            if (!Array.isArray(items) || items.length > 500 || items.some(item => !item || !validTenantId(item.id) || item.tenant_id !== tenantId || typeof item.legal_name !== "string")
                || typeof page?.total !== "number" || !Number.isSafeInteger(page.total) || page.total < 0) throw new Error("Invalid organization response");
            total = page.total;
            organizations.push(...items);
            if (new Set(organizations.map(item => item.id)).size !== organizations.length || (items.length === 0 && offset < total)) throw new Error("Invalid organization response");
            offset += items.length;
          } while (offset < total);
        }
        if (controller.signal.aborted) return;
        const next = { source, tenant: tenantId, networkAdmin: context.network_admin, networkId: context.network_id ?? null, organizations };
        setOptions(next);
        const persisted = certificationAccountId && account ? restoreScope(account, next) : null;
        const fallback = defaultScope(next);
        setChoice(previous => previous?.account === account && previous.tenant === tenantId &&
          allows(next, previous.value) ? previous : persisted ?? (fallback && account ? { account, tenant: tenantId, value: fallback } : null));
      } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not load current access"); }
    })();
    return () => controller.abort();
  }, [source, account, certificationAccountId, tenantId, discovery, loginTenantConfigured]);

  useEffect(() => {
    setIssued(null); setBusy(false);
    if (!source || !tenantId || !scopeKey || !selection) return;
    const controller = new AbortController(); setBusy(true); setError(null);
    void (async () => {
      try {
        const network = selection.kind === "network";
        const response = await serviceFetch("gateway", experimentSessionUrl(`${getGatewayBaseUrl()}/auth/${network ? "network-session" : "scoped-session"}`,session?.nightly_run), {
          method: "POST", headers: { Authorization: `Bearer ${source}`, "Content-Type": "application/json", "X-Tenant-ID": tenantId },
          body: JSON.stringify({ tenant_id: tenantId, ...(network ? {} : { organization_id: selection.organization_id }) }), signal: controller.signal, cache: "no-store",
        });
        if (response.status === 401 && !controller.signal.aborted) window.dispatchEvent(new Event("portal:reauthenticate"));
        if (!response.ok) throw new Error(response.status === 403 ? "Current access was refused. Select your scope again." : "Could not establish current access");
        const value = await response.json() as { access_token?: unknown; expires_in?: unknown };
        if (typeof value.access_token !== "string" || !value.access_token || typeof value.expires_in !== "number" || !Number.isFinite(value.expires_in) || value.expires_in <= 0) throw new Error("Invalid session response");
        if (!controller.signal.aborted) setIssued({ source, tenant: tenantId, key: scopeKey, token: value.access_token, expires: Date.now() + value.expires_in * 1000 });
      } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not establish current access"); }
      finally { if (!controller.signal.aborted) setBusy(false); }
    })();
    return () => controller.abort();
    // scopeKey is the complete immutable selection; it avoids object-identity renewals.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, tenantId, scopeKey, refresh]);

  useEffect(() => {
    if (!issued) return;
    const timer = setTimeout(() => { setIssued(null); setRefresh(value => value + 1); }, Math.max(1000, issued.expires - Date.now() - 30_000));
    return () => clearTimeout(timer);
  }, [issued]);
  useEffect(() => {
    const reject = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (!token || detail?.accessToken !== token || detail?.tenantId !== tenantId) return;
      setIssued(null);
      if (Date.now() - lastRecovery.current > 60_000) { lastRecovery.current = Date.now(); setRefresh(value => value + 1); }
      else setError("Current session was refused. Select your scope again.");
    };
    window.addEventListener("portal:refresh-tenant", reject);
    return () => window.removeEventListener("portal:refresh-tenant", reject);
  }, [token, tenantId]);
  const selectedOrganizationId = selection?.kind === "organization" ? selection.organization_id : null;
  useLayoutEffect(() => {
    setGatewayAuthSnapshot({ mode: "oidc", accessToken: tenantId ? token : source, apiKey: null, tenantId, organizationId: token ? selectedOrganizationId : null, tokenKind: tenantId ? token ? "tenant_session" : "none" : source ? "oidc" : "none" });
  }, [source, tenantId, token, selectedOrganizationId]);
  // Only actual authority changes remount pages. Credential renewal must retain
  // one-time enrollment results and unsaved forms in component state.
  const cacheScope = JSON.stringify([account, tenantId, selection ?? explicit]);
  const scopedCache = useMemo(() => ({ scope: cacheScope, client: new QueryClient({ defaultOptions: queries.getDefaultOptions() }) }), [queries, cacheScope]);
  const scopedQueries = scopedCache.client;
  useEffect(() => () => { void scopedQueries.cancelQueries(); scopedQueries.clear(); }, [scopedQueries]);
  const wasReady = useRef(false);
  useLayoutEffect(() => {
    if (wasReady.current && !token) {
      void scopedQueries.cancelQueries();
      // Reset observed query state without auto-refetching or remounting pages.
      for (const query of scopedQueries.getQueryCache().getAll()) query.reset();
    }
    wasReady.current = Boolean(token);
  }, [token, scopedQueries]);
  useEffect(() => { if (token) void scopedQueries.invalidateQueries(); }, [token, scopedQueries]);
  return <ScopeContext.Provider value={{ options: currentOptions, choice: currentChoice, identity: cacheScope, error, reload: () => { setIssued(null); setOptions(null); setChoice(null); storeScope(null); setDiscovery(tick => tick + 1); }, select: value => {
    if (!error && value && JSON.stringify(value) === scopeKey) return;
    if (value && (!currentOptions || !allows(currentOptions, value))) return;
    const next = value && account && tenantId ? { account, tenant: tenantId, value } : null;
    if (certificationAccountId) storeScope(next);
    setIssued(null); setError(null); setRefresh(tick => tick + 1); setChoice(next);
  } }}><QueryClientProvider key={scopedCache.scope} client={scopedQueries}><TenantSessionProvider value={{ accessToken: token, tokenKind: token ? "tenant_session" : tenantId ? "none" : source ? "oidc" : "none", switchError: error, switching: busy, refresh: () => { setIssued(null); setDiscovery(value => value + 1); } }}>{children}</TenantSessionProvider></QueryClientProvider></ScopeContext.Provider>;
}
