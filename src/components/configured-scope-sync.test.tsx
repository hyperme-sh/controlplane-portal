import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EdgeAuthSync } from "./edge-auth-sync";
import { CurrentScopeSelector } from "./configured-scope-sync";
import { getEdgeAuthSnapshot, setGatewayAuthSnapshot } from "@/lib/edge-openapi";
import { TenantProvider, TENANT_STORAGE_KEY, useTenant } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const gateway=process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8000";
const user=process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8002";
const tenant="00000000-0000-0000-0000-000000000001";
const otherTenant="00000000-0000-0000-0000-000000000002";
const org="00000000-0000-0000-0000-000000000011";
const identity=vi.hoisted(()=>({ token:"local-issuer",status:"authenticated" }));
vi.mock("next-auth/react",()=>({ useSession:()=>({ data:{ accessToken:identity.token,user:{email:"local@example.invalid"} },status:identity.status }) }));
function Controls() { const {setTenantId}=useTenant();return <><CurrentScopeSelector/><button onClick={()=>setTenantId(otherTenant)}>Other tenant</button></>; }
function setup() {
  localStorage.setItem(TENANT_STORAGE_KEY,tenant);
  const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
  const tree=()=> <QueryClientProvider client={client}><TenantProvider><EdgeAuthSync><Controls/></EdgeAuthSync></TenantProvider></QueryClientProvider>;
  const view=render(tree());return {...view,refresh:()=>view.rerender(tree())};
}
function ownOrganizations(network=false,items=[{id:org,tenant_id:tenant,legal_name:"Local org"}]) {
  server.use(
    http.get(`${user}/api/v1/authority/contexts`,()=>HttpResponse.json({tenants:[{id:tenant,name:"Local tenant",network_id:"local-network",network_admin:network},{id:otherTenant,name:"Other tenant",network_id:"other-network",network_admin:false}]})),
    http.get(`${user}/api/v1/organizations`,({request})=> {
      expect(request.headers.get("Authorization")).toBe(`Bearer ${identity.token}`);
      expect(request.headers.get("X-Tenant-ID")).toBe(tenant);
      return HttpResponse.json({items,total:items.length});
    }),
  );
}

beforeEach(()=>{vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED","true");identity.token="local-issuer";identity.status="authenticated";});
afterEach(()=>{vi.unstubAllEnvs();localStorage.clear();setGatewayAuthSnapshot({mode:"oidc",accessToken:null,tenantId:null,tokenKind:"none",apiKey:null});});

describe("Configured current scope",()=> {
  it("requires explicit own-org selection before exchange and never falls back to issuer",async()=> {
    ownOrganizations();const exchange=vi.fn();
    server.use(http.post(`${gateway}/auth/scoped-session`,async({request})=>{exchange(await request.json());expect(request.headers.get("Authorization")).toBe("Bearer local-issuer");return HttpResponse.json({access_token:"local-org-session",expires_in:300});}));
    const view=setup();
    await screen.findByRole("option",{name:"Local org"});
    expect(exchange).not.toHaveBeenCalled();expect(getEdgeAuthSnapshot().accessToken).toBeNull();
    fireEvent.change(screen.getByRole("combobox",{name:"Current scope"}),{target:{value:org}});
    await waitFor(()=>expect(getEdgeAuthSnapshot().accessToken).toBe("local-org-session"));
    expect(exchange).toHaveBeenCalledExactlyOnceWith({tenant_id:tenant,organization_id:org});
    expect(screen.queryByRole("option",{name:"Network administration"})).not.toBeInTheDocument();
    identity.status="unauthenticated";view.refresh();
    await waitFor(()=>expect(getEdgeAuthSnapshot().accessToken).toBeNull());view.unmount();
  });

  it("uses a distinct network session without fetching or inventing an org",async()=> {
    ownOrganizations(true);const orgLookup=vi.fn();
    server.use(http.get(`${user}/api/v1/organizations`,()=>{orgLookup();return HttpResponse.json({items:[]});}),http.post(`${gateway}/auth/network-session`,async({request})=>{expect(await request.json()).toEqual({tenant_id:tenant});return HttpResponse.json({access_token:"local-network-session",expires_in:300});}));
    const view=setup();await screen.findByRole("option",{name:"Network administration"});
    expect(orgLookup).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("combobox",{name:"Current scope"}),{target:{value:"network"}});
    await waitFor(()=>expect(getEdgeAuthSnapshot().accessToken).toBe("local-network-session"));view.unmount();
  });

  it("allows login without inventing protected access for an unassociated account",async()=> {
    ownOrganizations(false,[]);const view=setup();
    await screen.findByText("No organization access");
    expect(getEdgeAuthSnapshot().tokenKind).toBe("none");expect(getEdgeAuthSnapshot().accessToken).toBeNull();view.unmount();
  });

  it("keeps owner outage separate from issuer logout and leaves no raw fallback",async()=> {
    ownOrganizations();const reauthenticate=vi.fn();window.addEventListener("portal:reauthenticate",reauthenticate);
    server.use(http.post(`${gateway}/auth/scoped-session`,()=>new HttpResponse(null,{status:503})));
    const view=setup();await screen.findByRole("option",{name:"Local org"});
    fireEvent.change(screen.getByRole("combobox",{name:"Current scope"}),{target:{value:org}});
    await screen.findByText("Could not establish current access");
    expect(reauthenticate).not.toHaveBeenCalled();expect(getEdgeAuthSnapshot().accessToken).toBeNull();
    view.unmount();window.removeEventListener("portal:reauthenticate",reauthenticate);
  });

  it("clears account-bound scope immediately when issuer identity changes",async()=> {
    ownOrganizations();server.use(http.post(`${gateway}/auth/scoped-session`,()=>HttpResponse.json({access_token:"local-first-session",expires_in:300})));
    const view=setup();await screen.findByRole("option",{name:"Local org"});
    fireEvent.change(screen.getByRole("combobox",{name:"Current scope"}),{target:{value:org}});
    await waitFor(()=>expect(getEdgeAuthSnapshot().accessToken).toBe("local-first-session"));
    identity.token="local-second-issuer";view.refresh();
    expect(getEdgeAuthSnapshot().accessToken).toBeNull();
    await waitFor(()=>expect(screen.getByRole("combobox",{name:"Current scope"})).toHaveValue(""));view.unmount();
  });

  it("discards a late session result after tenant selection changes",async()=> {
    ownOrganizations();let release!:()=>void;const held=new Promise<void>(resolve=>{release=resolve;});const started=vi.fn();
    server.use(http.post(`${gateway}/auth/scoped-session`,async()=>{started();await held;return HttpResponse.json({access_token:"stale-first-tenant",expires_in:300});}),http.get(`${user}/api/v1/organizations`,({request})=>HttpResponse.json({items:request.headers.get("X-Tenant-ID")===tenant?[{id:org,tenant_id:tenant,legal_name:"Local org"}]:[]})));
    const view=setup();await screen.findByRole("option",{name:"Local org"});
    fireEvent.change(screen.getByRole("combobox",{name:"Current scope"}),{target:{value:org}});
    await waitFor(()=>expect(started).toHaveBeenCalled());fireEvent.click(screen.getByRole("button",{name:"Other tenant"}));
    await act(async()=>{release();});await screen.findByText("No organization access");
    expect(getEdgeAuthSnapshot().tenantId).toBe(otherTenant);expect(getEdgeAuthSnapshot().accessToken).toBeNull();view.unmount();
  });
});
