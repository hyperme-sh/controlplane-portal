import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EdgeAuthSync } from "./edge-auth-sync";
import { useTenantSession } from "./tenant-session-context";
import { CurrentScopeSelector } from "./configured-scope-sync";
import { getEdgeAuthSnapshot, setGatewayAuthSnapshot } from "@/lib/edge-openapi";
import { TenantProvider, TENANT_STORAGE_KEY, useTenant } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const gateway=process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8000";
const user=process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8002";
const tenant="00000000-0000-0000-0000-000000000001";
const otherTenant="00000000-0000-0000-0000-000000000002";
const org="00000000-0000-0000-0000-000000000011";
const alternate="00000000-0000-0000-0000-000000000012";
const identity=vi.hoisted(()=>({ token:"local-issuer",status:"authenticated",subject:"local-first-person" }));
vi.mock("next-auth/react",()=>({ useSession:()=>({ data:{ accessToken:identity.token,accountSubject:identity.subject,user:{email:"local@example.invalid"} },status:identity.status }) }));
function RefreshAccess() { const session=useTenantSession();return <button onClick={session.refresh}>Refresh current access</button>; }
function Controls() { const {setTenantId}=useTenant();return <><CurrentScopeSelector/><button onClick={()=>setTenantId(otherTenant)}>Other tenant</button></>; }
function Records() { const {tokenKind}=useTenantSession();const result=useQuery({queryKey:["protected-records",tenant],enabled:tokenKind==="tenant_session",queryFn:async()=>getEdgeAuthSnapshot().accessToken});return <p>{result.data ? `Record ${result.data}` : "No cached records"}</p>; }
function setup(extra?:React.ReactNode, storedTenant=tenant) {
  localStorage.setItem(TENANT_STORAGE_KEY,storedTenant);
  const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
  const tree=()=> <QueryClientProvider client={client}><TenantProvider><EdgeAuthSync><Controls/>{extra}</EdgeAuthSync></TenantProvider></QueryClientProvider>;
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

beforeEach(()=>{
  vi.stubEnv("NEXT_PUBLIC_LOGIN_TENANT_ID",tenant);
  vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED","true");
  identity.token="local-issuer";identity.status="authenticated";identity.subject="local-first-person";
  server.use(http.get(`${user}/api/v1/authority/organizations`, () => new HttpResponse(null, {status: 404})));
});
afterEach(()=>{cleanup();vi.unstubAllEnvs();localStorage.clear();sessionStorage.clear();setGatewayAuthSnapshot({mode:"oidc",accessToken:null,tenantId:null,tokenKind:"none",apiKey:null});});

describe("Configured current scope",()=> {
  it.each([
    { role: "network admin", network: true, value: "network" },
    { role: "leaser", network: false, value: org },
  ])("gives the fleet and dashboard controls distinct labels for a $role", async ({ network, value }) => {
    ownOrganizations(network);
    server.use(http.post(`${gateway}/auth/${network ? "network-session" : "scoped-session"}`, () =>
      HttpResponse.json({ access_token: "selected-scope-session", expires_in: 300 })));

    setup(<CurrentScopeSelector id="fleet-authority-scope" label="Fleet scope" />);
    expect(screen.getByText("Fleet scope", { selector: "label" })).toBeVisible();
    await waitFor(() => {
      expect(screen.getByRole("combobox", { name: "Current scope", exact: true })).toHaveValue(value);
      expect(screen.getByRole("combobox", { name: "Fleet scope", exact: true })).toHaveValue(value);
    });
  });

  it.each([true, false])("reads live organizations before exchanging scope when switching tenants (%s)", async allowed => {
    ownOrganizations();
    const legacy = vi.fn();
    const requested = vi.fn();
    const exchange = vi.fn();
    server.use(
      http.get(`${user}/api/v1/authority/organizations`, ({request}) => {
        const selected = new URL(request.url).searchParams.get("tenant_id");
        requested(selected);
        expect(request.headers.get("Authorization")).toBe("Bearer local-issuer");
        expect(request.headers.get("X-Tenant-ID")).toBeNull();
        if (!allowed && selected === otherTenant) return new HttpResponse(null, {status: 403});
        return HttpResponse.json({items: [{
          id: selected === tenant ? org : alternate, tenant_id: selected, legal_name: "Current organization",
        }], total: 1});
      }),
      http.get(`${user}/api/v1/organizations`, () => { legacy(); return new HttpResponse(null, {status: 403}); }),
      http.post(`${gateway}/auth/scoped-session`, async ({request}) => {
        const body = await request.json() as {tenant_id: string; organization_id: string};
        exchange(body);
        return HttpResponse.json({access_token: body.tenant_id, expires_in: 300});
      }),
    );
    setup();
    await waitFor(() => expect(getEdgeAuthSnapshot().accessToken).toBe(tenant));
    expect(exchange).toHaveBeenCalledWith({tenant_id: tenant, organization_id: org});
    fireEvent.click(screen.getByRole("button", {name: "Other tenant"}));
    await waitFor(() => expect(requested).toHaveBeenLastCalledWith(otherTenant));
    if (allowed) {
      await waitFor(() => expect(getEdgeAuthSnapshot().accessToken).toBe(otherTenant));
      expect(exchange).toHaveBeenLastCalledWith({tenant_id: otherTenant, organization_id: alternate});
    } else {
      await screen.findByText("Could not load current organizations");
      expect(exchange).toHaveBeenCalledTimes(1);
      expect(getEdgeAuthSnapshot().accessToken).toBeNull();
    }
    expect(legacy).not.toHaveBeenCalled();
  });

  it("re-establishes network administration on reload and refuses it after grant withdrawal",async()=> {
    ownOrganizations(true);const exchange=vi.fn();
    server.use(http.post(`${gateway}/auth/network-session`,()=>{exchange();return HttpResponse.json({access_token:"network-session",expires_in:300});}));
    let view=setup();
    await waitFor(()=>expect(exchange).toHaveBeenCalledTimes(1));
    view.unmount();
    view=setup();
    await waitFor(()=>expect(exchange).toHaveBeenCalledTimes(2));
    const selector = screen.getByRole("combobox",{name:"Current scope"});
    expect(selector).toHaveValue("network");
    expect(selector).toHaveAttribute("id", "current-authority-scope");
    view.unmount();
    ownOrganizations(false,[]);
    view=setup();
    await screen.findByText("No organization access");
    expect(screen.queryByRole("option",{name:"Network administration"})).not.toBeInTheDocument();
    expect(exchange).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it("restores an authorized organization choice on reload without leaking it to another account",async()=> {
    const secondOrg="00000000-0000-0000-0000-000000000012";
    ownOrganizations(false,[{id:org,tenant_id:tenant,legal_name:"Local org"},{id:secondOrg,tenant_id:tenant,legal_name:"Second org"}]);
    const exchange=vi.fn();
    server.use(http.post(`${gateway}/auth/scoped-session`,async({request})=>{exchange(await request.json());return HttpResponse.json({access_token:"organization-session",expires_in:300});}));
    let view=setup();
    await waitFor(()=>expect(exchange).toHaveBeenLastCalledWith({tenant_id:tenant,organization_id:org}));
    fireEvent.change(screen.getByRole("combobox",{name:"Current scope"}),{target:{value:secondOrg}});
    await waitFor(()=>expect(exchange).toHaveBeenLastCalledWith({tenant_id:tenant,organization_id:secondOrg}));
    view.unmount();
    exchange.mockClear();
    view=setup();
    await waitFor(()=>expect(exchange).toHaveBeenCalledExactlyOnceWith({tenant_id:tenant,organization_id:secondOrg}));
    expect(screen.getByRole("combobox",{name:"Current scope"})).toHaveValue(secondOrg);
    view.unmount();
    identity.subject="local-second-person";
    exchange.mockClear();
    view=setup();
    await waitFor(()=>expect(exchange).toHaveBeenCalledExactlyOnceWith({tenant_id:tenant,organization_id:org}));
    view.unmount();
  });

  it("uses the configured authorized landing instead of a stale valid tenant",async()=> {
    ownOrganizations();const exchange=vi.fn();
    server.use(http.post(`${gateway}/auth/scoped-session`,async({request})=>{exchange(await request.json());return HttpResponse.json({access_token:"landing-session",expires_in:300});}));
    const view=setup(undefined,otherTenant);
    await screen.findByRole("option",{name:"Local org"});
    expect(getEdgeAuthSnapshot().tenantId).toBe(tenant);
    await waitFor(()=>expect(exchange).toHaveBeenCalledExactlyOnceWith({tenant_id:tenant,organization_id:org}));
    view.unmount();
  });

  it.each([undefined, "", "invalid-tenant"])("shows missing deployment configuration rather than using stored access (%s)",async landing=> {
    vi.stubEnv("NEXT_PUBLIC_LOGIN_TENANT_ID",landing);
    const contexts=vi.fn();const exchange=vi.fn();
    server.use(http.get(`${user}/api/v1/authority/contexts`,()=>{contexts();return HttpResponse.json({tenants:[{id:otherTenant,network_admin:true}]});}),http.post(`${gateway}/auth/network-session`,()=>{exchange();return new HttpResponse(null,{status:403});}));
    const view=setup(undefined,otherTenant);
    await screen.findByText("The sign-in tenant is not configured. Contact your administrator.");
    expect(getEdgeAuthSnapshot().tenantId).toBeNull();
    expect(getEdgeAuthSnapshot().accessToken).toBeNull();
    expect(localStorage.getItem(TENANT_STORAGE_KEY)).toBeNull();
    expect(contexts).not.toHaveBeenCalled();expect(exchange).not.toHaveBeenCalled();view.unmount();
  });

  it("keeps unavailable configured access visible without selecting another authorized tenant",async()=> {
    const organizations=vi.fn();const exchange=vi.fn();
    server.use(http.get(`${user}/api/v1/authority/contexts`,()=>HttpResponse.json({tenants:[{id:otherTenant,network_admin:true}]})),http.get(`${user}/api/v1/organizations`,()=>{organizations();return HttpResponse.json({items:[],total:0});}),http.post(`${gateway}/auth/network-session`,()=>{exchange();return new HttpResponse(null,{status:403});}));
    const view=setup(undefined,otherTenant);
    await screen.findByText("No access to the selected tenant");
    expect(getEdgeAuthSnapshot().tenantId).toBe(tenant);expect(getEdgeAuthSnapshot().accessToken).toBeNull();
    expect(organizations).not.toHaveBeenCalled();expect(exchange).not.toHaveBeenCalled();view.unmount();
  });

  it("discovers a first-time individual without inventing organization or spending access",async()=> {
    vi.stubEnv("NEXT_PUBLIC_LOGIN_TENANT_ID",tenant);
    let enrolled=false;
    const provision=vi.fn();const exchange=vi.fn();
    server.use(
      http.get(`${user}/api/v1/authority/contexts`,()=>HttpResponse.json({tenants:enrolled?[{id:tenant,name:"Local tenant",network_id:"local-network",network_admin:false}]:[]})),
      http.post(`${user}/api/v1/authority/login-tenant`,async({request})=>{
        expect(request.headers.get("Authorization")).toBe("Bearer local-issuer");
        expect(request.headers.get("X-Tenant-ID")).toBeNull();
        expect(await request.text()).toBe("");
        enrolled=true;provision();return new HttpResponse(null,{status:204});
      }),
      http.get(`${user}/api/v1/organizations`,()=>HttpResponse.json({items:[],total:0})),
      http.post(`${gateway}/auth/scoped-session`,()=>{exchange();return new HttpResponse(null,{status:403});}),
      http.post(`${gateway}/auth/network-session`,()=>{exchange();return new HttpResponse(null,{status:403});}),
    );
    const view=setup();await screen.findByText("No organization access");
    expect(provision).toHaveBeenCalledOnce();expect(exchange).not.toHaveBeenCalled();
    expect(screen.queryByRole("option",{name:"Network administration"})).not.toBeInTheDocument();
    expect(getEdgeAuthSnapshot().accessToken).toBeNull();view.unmount();
  });

  it("uses the sole authorized organization by default and never falls back to issuer",async()=> {
    ownOrganizations();const exchange=vi.fn();
    server.use(http.post(`${gateway}/auth/scoped-session`,async({request})=>{exchange(await request.json());expect(request.headers.get("Authorization")).toBe("Bearer local-issuer");return HttpResponse.json({access_token:"local-org-session",expires_in:300});}));
    const view=setup();
    await screen.findByRole("option",{name:"Local org"});
    await waitFor(()=>expect(getEdgeAuthSnapshot().accessToken).toBe("local-org-session"));
    expect(exchange).toHaveBeenCalledExactlyOnceWith({tenant_id:tenant,organization_id:org});
    expect(screen.queryByRole("option",{name:"Network administration"})).not.toBeInTheDocument();
    identity.status="unauthenticated";view.refresh();
    await waitFor(()=>expect(getEdgeAuthSnapshot().accessToken).toBeNull());view.unmount();
  });

  it("uses a distinct network session without fetching or inventing an org",async()=> {
    ownOrganizations(true);const orgLookup=vi.fn();
    server.use(http.get(`${user}/api/v1/organizations`,()=>{orgLookup();return HttpResponse.json({items:[],total:0});}),http.post(`${gateway}/auth/network-session`,async({request})=>{expect(await request.json()).toEqual({tenant_id:tenant});return HttpResponse.json({access_token:"local-network-session",expires_in:300});}));
    const view=setup();await screen.findByRole("option",{name:"Network administration"});
    expect(orgLookup).not.toHaveBeenCalled();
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
    ownOrganizations();server.use(http.post(`${gateway}/auth/scoped-session`,({request})=>HttpResponse.json({
      access_token:request.headers.get("Authorization")==="Bearer local-issuer" ? "local-first-session" : "local-second-session",expires_in:300,
    })));
    const view=setup();await screen.findByRole("option",{name:"Local org"});
    fireEvent.change(screen.getByRole("combobox",{name:"Current scope"}),{target:{value:org}});
    await waitFor(()=>expect(getEdgeAuthSnapshot().accessToken).toBe("local-first-session"));
    identity.token="local-second-issuer";identity.subject="local-second-person";view.refresh();
    expect(getEdgeAuthSnapshot().accessToken).toBeNull();
    await waitFor(()=>expect(getEdgeAuthSnapshot().accessToken).toBe("local-second-session"));view.unmount();
  });

  it("revalidates the same default scope after normal same-account issuer rotation",async()=> {
    ownOrganizations();const exchange=vi.fn();
    server.use(http.post(`${gateway}/auth/scoped-session`,({request})=>{exchange(request.headers.get("Authorization"));return HttpResponse.json({access_token:request.headers.get("Authorization")==="Bearer local-issuer"?"first-session":"renewed-session",expires_in:300});}));
    const view=setup();await screen.findByRole("option",{name:"Local org"});
    await waitFor(()=>expect(getEdgeAuthSnapshot().accessToken).toBe("first-session"));
    identity.token="local-renewed-issuer";view.refresh();
    expect(getEdgeAuthSnapshot().accessToken).toBeNull();
    await waitFor(()=>expect(getEdgeAuthSnapshot().accessToken).toBe("renewed-session"));
    expect(screen.getByRole("combobox",{name:"Current scope"})).toHaveValue(org);
    expect(exchange).toHaveBeenCalledTimes(2);view.unmount();
  });

  it("uses a stable default when several organizations are authorized and allows switching", async()=> {
    ownOrganizations(false,[{id:alternate,tenant_id:tenant,legal_name:"Other org"},{id:org,tenant_id:tenant,legal_name:"Local org"}]);
    server.use(http.post(`${gateway}/auth/scoped-session`,async({request})=>{
      const selected = (await request.json() as {organization_id:string}).organization_id;
      return HttpResponse.json({access_token:selected,expires_in:300});
    }));
    const view=setup();
    await waitFor(()=>expect(getEdgeAuthSnapshot().accessToken).toBe(org));
    fireEvent.change(screen.getByRole("combobox",{name:"Current scope"}),{target:{value:alternate}});
    await waitFor(()=>expect(getEdgeAuthSnapshot().accessToken).toBe(alternate));
    view.unmount();
  });

  it("isolates tenant-keyed cached protected records when the organization changes and refetch is refused",async()=> {
    const otherOrg="00000000-0000-0000-0000-000000000012";
    ownOrganizations(false,[{id:org,tenant_id:tenant,legal_name:"Local org"},{id:otherOrg,tenant_id:tenant,legal_name:"Other local org"}]);
    server.use(http.post(`${gateway}/auth/scoped-session`,async({request})=>(await request.json() as {organization_id:string}).organization_id===org?HttpResponse.json({access_token:"first-org-record",expires_in:300}):new HttpResponse(null,{status:403})));
    const view=setup(<Records/>);await screen.findByRole("option",{name:"Local org"});
    fireEvent.change(screen.getByRole("combobox",{name:"Current scope"}),{target:{value:org}});
    await screen.findByText("Record first-org-record");
    fireEvent.change(screen.getByRole("combobox",{name:"Current scope"}),{target:{value:otherOrg}});
    expect(screen.queryByText("Record first-org-record")).not.toBeInTheDocument();
    await screen.findByText("Current access was refused. Select your scope again.");
    expect(screen.queryByText("Record first-org-record")).not.toBeInTheDocument();
    expect(getEdgeAuthSnapshot().accessToken).toBeNull();view.unmount();
  });

  it("keeps local page state during scheduled same-scope credential renewal",async()=> {
    ownOrganizations();let exchanges=0;
    server.use(http.post(`${gateway}/auth/scoped-session`,()=>{exchanges++;return HttpResponse.json({access_token:`renewal-${exchanges}`,expires_in:exchanges===1?31:300});}));
    const view=setup(<input aria-label="Unsaved enrollment result" defaultValue=""/>);
    await screen.findByRole("option",{name:"Local org"});
    await waitFor(()=>expect(getEdgeAuthSnapshot().accessToken).toBe("renewal-1"));
    fireEvent.change(screen.getByRole("textbox",{name:"Unsaved enrollment result"}),{target:{value:"keep this once-only result"}});
    await waitFor(()=>expect(getEdgeAuthSnapshot().accessToken).toBe("renewal-2"),{timeout:4000});
    expect(screen.getByRole("textbox",{name:"Unsaved enrollment result"})).toHaveValue("keep this once-only result");view.unmount();
  });

  it("rediscovers current organizations after a successful enrollment refresh",async()=> {
    let granted=false;ownOrganizations(false,[]);
    server.use(http.get(`${user}/api/v1/organizations`,()=>HttpResponse.json({items:granted?[{id:org,tenant_id:tenant,legal_name:"New own organization"}]:[],total:granted?1:0})));
    const view=setup(<RefreshAccess/>);await screen.findByText("No organization access");
    granted=true;fireEvent.click(screen.getByRole("button",{name:"Refresh current access"}));
    server.use(http.post(`${gateway}/auth/scoped-session`,()=>HttpResponse.json({access_token:"new-org-session",expires_in:300})));
    await screen.findByRole("option",{name:"New own organization"});
    await waitFor(()=>expect(getEdgeAuthSnapshot().accessToken).toBe("new-org-session"));
    view.unmount();
  });

  it("discovers and allows selection after the first 500 organizations",async()=> {
    ownOrganizations();const organizations=Array.from({length:501},(_,i)=>({id:`00000000-0000-0000-0000-${(i+100).toString(16).padStart(12,"0")}`,tenant_id:tenant,legal_name:`Own organization ${i+1}`}));
    const pages:number[]=[];
    server.use(http.get(`${user}/api/v1/organizations`,({request})=>{const offset=Number(new URL(request.url).searchParams.get("offset"));pages.push(offset);return HttpResponse.json({items:organizations.slice(offset,offset+500),total:501});}),http.post(`${gateway}/auth/scoped-session`,async({request})=>{
      const body = await request.json() as {tenant_id:string;organization_id:string};
      expect(body.tenant_id).toBe(tenant);
      return HttpResponse.json({access_token:body.organization_id===organizations[500].id ? "last-own-org-session":"default-org-session",expires_in:300});
    }));
    const view=setup();await screen.findByRole("option",{name:"Own organization 501"});
    fireEvent.change(screen.getByRole("combobox",{name:"Current scope"}),{target:{value:organizations[500].id}});
    await waitFor(()=>expect(getEdgeAuthSnapshot().accessToken).toBe("last-own-org-session"));
    expect(pages).toEqual([0,500]);view.unmount();
  });

  it.each(["contexts","organizations"])("requests normal issuer recovery when %s discovery rejects the issuer",async(stage)=> {
    ownOrganizations();const recover=vi.fn();window.addEventListener("portal:reauthenticate",recover);
    server.use(http.get(`${user}/api/v1/${stage==="contexts"?"authority/contexts":"organizations"}`,()=>new HttpResponse(null,{status:401})));
    const view=setup();
    await screen.findByText(stage==="contexts"?"Could not load current access":"Could not load current organizations");
    expect(recover).toHaveBeenCalledTimes(1);expect(getEdgeAuthSnapshot().accessToken).toBeNull();
    view.unmount();window.removeEventListener("portal:reauthenticate",recover);
  });

  it("discards a late session result after tenant selection changes",async()=> {
    ownOrganizations();let release!:()=>void;const held=new Promise<void>(resolve=>{release=resolve;});const started=vi.fn();
    server.use(http.post(`${gateway}/auth/scoped-session`,async()=>{started();await held;return HttpResponse.json({access_token:"stale-first-tenant",expires_in:300});}),http.get(`${user}/api/v1/organizations`,({request})=>HttpResponse.json({items:request.headers.get("X-Tenant-ID")===tenant?[{id:org,tenant_id:tenant,legal_name:"Local org"}]:[],total:request.headers.get("X-Tenant-ID")===tenant?1:0})));
    const view=setup();await screen.findByRole("option",{name:"Local org"});
    fireEvent.change(screen.getByRole("combobox",{name:"Current scope"}),{target:{value:org}});
    await waitFor(()=>expect(started).toHaveBeenCalled());fireEvent.click(screen.getByRole("button",{name:"Other tenant"}));
    await act(async()=>{release();});await screen.findByText("No organization access");
    expect(getEdgeAuthSnapshot().tenantId).toBe(otherTenant);expect(getEdgeAuthSnapshot().accessToken).toBeNull();view.unmount();
  });
});
