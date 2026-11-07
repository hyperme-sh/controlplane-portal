import {cleanup,render,screen,waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {clearCertificationIntents} from "@/lib/operator/certification-intents";
import {HostCertificationPage,type CertificationHost} from "./host-certification";

const fetcher=vi.hoisted(()=>vi.fn());
const auth=vi.hoisted(()=>({value:{tenantId:"network-a",accessToken:"session-a",tokenKind:"tenant_session"}}));
vi.mock("@/lib/portal-fetch",()=>({hypermeshFetch:fetcher}));
vi.mock("@/lib/edge-openapi",()=>({getEdgeAuthSnapshot:()=>auth.value}));
const host:CertificationHost={device_id:"node-a",host_name:"J4012-1",class_id:"nx-volume",certification_state:"green",certificate_current:false,certified_at:null,certificate_expires_at:null,inventory_matches:false,heartbeat_at:"2026-11-07T00:00:00Z",heartbeat_fresh:true,sell_state:"paused",schedule_hold:false,request_supported:true,measurement_supported:true,blockers:["Current host certificate requires a separate accepted measurement."],benchmark:{run_id:"benchmark-a",state:"passed",decision:"approved",approved_at:"2026-11-07T00:00:00Z",catalog_id:"llama",completed_at:"2026-11-06T23:00:00Z"},latest_job:{job_id:"job-a",status:"failed",created_at:"2026-11-07T00:00:00Z",completed_at:"2026-11-07T00:01:00Z",dispatch_reason:null,result_effects_completed_at:"2026-11-07T00:01:01Z"}};
const model={class_id:"nx-volume",catalog_id:"llama",context_tokens:16384,file_hash:"sha256:model",source_ref:"repo@commit/model.gguf",image_digest:"runtime@sha256:pin"};
const page={hosts:[host],measurement_models:[model],observed_at:"2026-11-07T01:00:00Z",next_cursor:null};
function show(canRun=true){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});render(<QueryClientProvider client={client}><HostCertificationPage tenantId="network-a" accountId="operator-a" enabled canRun={canRun}/></QueryClientProvider>);return userEvent.setup();}
beforeEach(()=>{clearCertificationIntents();fetcher.mockReset();fetcher.mockResolvedValue(page);auth.value={tenantId:"network-a",accessToken:"session-a",tokenKind:"tenant_session"};});
afterEach(()=>{cleanup();sessionStorage.clear();});
it("shows approved benchmark separately from failed certification and unknown reason",async()=>{
 fetcher.mockResolvedValue({...page,hosts:[{...host,certification_state:"suspended",measurement_supported:false,measurement_blockers:["Recover suspended certification before reference measurements."]}]});
 show();expect(await screen.findByText(/Not currently certified \(suspended\)/)).toBeInTheDocument();
 expect(screen.getByText(/approval alone does not issue a host certificate/)).toBeInTheDocument();
 expect(screen.getByText(/No detailed failure reason was retained/)).toBeInTheDocument();
 expect(screen.getByRole("link",{name:"Review reference benchmarks"})).toHaveAttribute("href","/operator/benchmarks");
});
it("requests existing certification window with preemption explicitly disabled",async()=>{
 fetcher.mockImplementation((_path,init)=>Promise.resolve(init?.method==="POST"?{status:"certifying",cert_job_id:"new-job"}:page));
 const user=show();await user.click(await screen.findByRole("button",{name:"Run certification on J4012-1"}));
 await waitFor(()=>expect(fetcher).toHaveBeenCalledWith("/api/v1/hypermesh/host-certification/overrides",{method:"POST",body:JSON.stringify({device_id:"node-a",preempt:false})}));
 expect(await screen.findByText(/must finish the job before a certificate is issued/)).toBeInTheDocument();
 expect(screen.getByText(/Not currently certified/)).toBeInTheDocument();
});
it("keeps resolution access separate from benchmark review",async()=>{
 show(false);expect(await screen.findByRole("button",{name:"Run certification on J4012-1"})).toBeDisabled();
 expect(screen.getByRole("button",{name:"Authorize measurements on J4012-1"})).toBeEnabled();
});
it("does not offer unsupported native certification or fake success",async()=>{
 fetcher.mockResolvedValue({...page,hosts:[{...host,host_name:"MACMINI-1",class_id:"darwin-arm64-lab",request_supported:false,measurement_supported:false,blockers:["No control-plane certificate evaluator yet."]}]});
 show();expect(await screen.findByRole("button",{name:"Run certification on MACMINI-1"})).toBeDisabled();
 expect(screen.getByText("No control-plane certificate evaluator yet.")).toBeInTheDocument();
});
it("reuses the exact measurement intent after an ambiguous request failure",async()=>{
 const bodies:string[]=[];
 fetcher.mockImplementation((_path,init)=>{
  if(init?.method!=="POST")return Promise.resolve(page);
  bodies.push(init.body);return bodies.length===1?Promise.reject(new Error("Request outcome unknown")):Promise.resolve({run_id:JSON.parse(init.body).run_id});
 });
 const user=show();await user.click(await screen.findByRole("button",{name:"Authorize measurements on J4012-1"}));
 await screen.findByText("Request outcome unknown");await user.click(screen.getByRole("button",{name:"Authorize measurements on J4012-1"}));
 expect(await screen.findByText(/Continue measurements on J4012-1/)).toBeInTheDocument();
 expect(bodies).toHaveLength(2);expect(bodies[0]).toEqual(bodies[1]);expect(JSON.parse(bodies[0]).catalog_id).toBe("llama");
});
it("does not submit stale host selection after a network switch",async()=>{
 const user=show();const button=await screen.findByRole("button",{name:"Run certification on J4012-1"});auth.value={...auth.value,tenantId:"network-b"};await user.click(button);
 expect(fetcher.mock.calls.some(call=>call[1]?.method==="POST")).toBe(false);
 expect(screen.getByText(/Network changed/)).toBeInTheDocument();
});
it("does not show success returned after account session changes",async()=>{
 let complete!:(value:unknown)=>void;
 fetcher.mockImplementation((_path,init)=>init?.method==="POST"?new Promise(resolve=>{complete=resolve;}):Promise.resolve(page));
 const user=show();await user.click(await screen.findByRole("button",{name:"Run certification on J4012-1"}));
 auth.value={...auth.value,accessToken:"session-b"};complete({status:"certifying",cert_job_id:"new-job"});
 await waitFor(()=>expect(screen.getByRole("button",{name:"Run certification on J4012-1"})).toBeEnabled());
 expect(screen.queryByText(/Certification window certifying/)).not.toBeInTheDocument();
});
it("reports API failure without invented hosts",async()=>{
 fetcher.mockRejectedValue(new Error("unavailable"));show();expect(await screen.findByRole("alert")).toHaveTextContent("Could not load live host state");expect(screen.queryByText("J4012-1")).not.toBeInTheDocument();
});
it("restores the selected pending model and continuation after a token-renewal remount",async()=>{
 const bodies:string[]=[];
 fetcher.mockImplementation((_path,init)=>{
  if(init?.method!=="POST")return Promise.resolve({...page,measurement_models:[model,{...model,catalog_id:"second-model"}]});
  bodies.push(init.body);return bodies.length===1?Promise.reject(new Error("Request outcome unknown")):Promise.resolve({run_id:JSON.parse(init.body).run_id});
 });
 let user=show();await user.selectOptions(await screen.findByRole("combobox"),"second-model");
 await user.click(screen.getByRole("button",{name:"Authorize measurements on J4012-1"}));await screen.findByText("Request outcome unknown");
 cleanup();auth.value={...auth.value,accessToken:"renewed-session"};user=show();
 expect(await screen.findByRole("combobox")).toHaveValue("second-model");
 await user.click(screen.getByRole("button",{name:"Authorize measurements on J4012-1"}));
 await screen.findByText(/Continue measurements on J4012-1/);expect(bodies[1]).toBe(bodies[0]);
 cleanup();show();expect(await screen.findByText(/Continue measurements on J4012-1/)).toBeInTheDocument();
});
it("recovers an ambiguous request already stored by the owner without creating competing work",async()=>{
 let created:string|null=null;
 fetcher.mockImplementation((_path,init)=>{
  if(init?.method==="POST"){created=JSON.parse(init.body).run_id;return Promise.reject(new Error("Request outcome unknown"));}
  return Promise.resolve({...page,hosts:[created?{...host,measurement_supported:false,request_supported:false,active_plan:{run_id:created,purpose:"lab-qualification-v1",catalog_id:"llama",expires_at:"2030-01-01"}}:host]});
 });
 let user=show();await user.click(await screen.findByRole("button",{name:"Authorize measurements on J4012-1"}));await screen.findByText("Request outcome unknown");
 cleanup();auth.value={...auth.value,accessToken:"renewed-session"};user=show();
 const recover=await screen.findByRole("button",{name:"Recover measurement continuation on J4012-1"});
 expect(screen.getByRole("button",{name:"Authorize measurements on J4012-1"})).toBeDisabled();
 await user.click(recover);expect(await screen.findByText(/Continue measurements on J4012-1/)).toBeInTheDocument();
 expect(fetcher.mock.calls.filter(call=>call[1]?.method==="POST")).toHaveLength(1);
 expect(screen.getByText(new RegExp(created!),{selector:"code"})).toBeInTheDocument();
});

it("shows reference-only blockers without hiding an available certification retry",async()=>{
 fetcher.mockResolvedValue({...page,hosts:[{...host,certification_state:"suspended",measurement_supported:false,measurement_blockers:["Recover suspended certification before reference measurements."]}]});
 show();expect(await screen.findByRole("button",{name:"Authorize measurements on J4012-1"})).toBeDisabled();
 expect(screen.getByRole("button",{name:"Run certification on J4012-1"})).toBeEnabled();
 expect(screen.getByText(/Reference measurements: Recover suspended/)).toBeInTheDocument();
});
