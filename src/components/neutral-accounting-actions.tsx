"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { AccountingOverview } from "./accounting-overview";
import { useAccountingCapabilities } from "@/hooks/use-accounting";
import { quantitySchema } from "@/lib/accounting-contract";
import { accountingClient, accountingOwnerRequest } from "@/lib/accounting-client";
import { getAiServiceBaseUrl, getMarketplaceServiceBaseUrl } from "@/lib/service-urls";

const listingSchema = z.object({items: z.array(z.object({id:z.string().uuid(),title:z.string(),price_type:z.string(),
  accounting_quantity:quantitySchema.nullish()}))});

export function NeutralMarketplace() {
  const caps = useAccountingCapabilities(); const queryClient = useQueryClient();
  const listings = useQuery({queryKey:["neutral-marketplace",caps.scope.tenantId,caps.scope.organizationId,caps.scope.subject],
    enabled:caps.scope.enabled && Boolean(caps.data), retry:false,
    queryFn:async()=>listingSchema.parse(await accountingOwnerRequest(caps.scope,getMarketplaceServiceBaseUrl(),"/api/v1/marketplace/listings"))});
  const purchase = useMutation({mutationFn:async(id:string)=>{
    await accountingOwnerRequest(caps.scope,getMarketplaceServiceBaseUrl(),`/api/v1/marketplace/listings/${encodeURIComponent(id)}/purchase`,"POST",{});
    // The purchase has committed even if the separate access read is unavailable.
    await queryClient.invalidateQueries({queryKey:["accounting"]});
    try {
      const entitlement=await accountingClient.entitlement(caps.scope,id);
      return {accessVerified:entitlement.allowed};
    } catch { return {accessVerified:false}; }
  }});
  return <section className="space-y-4"><h1>Marketplace</h1><AccountingOverview />
    {listings.isError && <p role="alert">Listings are unavailable.</p>}
    <ul>{listings.data?.items.map(item=><li key={item.id} className="space-y-2 border p-4"><h2>{item.title}</h2>
      <p>{item.accounting_quantity ? `${item.accounting_quantity.amount} ${item.accounting_quantity.unit}` : item.price_type === "free" ? "Free" : "Accounting price unavailable"}</p>
      <button disabled={!caps.scope.enabled || purchase.isPending || !caps.data?.operations.includes("entitlement") ||
        (item.price_type!=="free" && (!item.accounting_quantity || !caps.data.units.includes(item.accounting_quantity.unit)))}
        onClick={()=>purchase.mutate(item.id)}>Purchase {item.title}</button></li>)}</ul>
    {purchase.isError && <p role="alert">Purchase was refused or is unavailable.</p>}
    {purchase.isSuccess && <p role="status">{purchase.data.accessVerified ? "Purchase complete. Content access authorized." : "Purchase complete. Content access could not be verified; quotas have been refreshed."}</p>}
  </section>;
}

export function NeutralInference() {
  const caps=useAccountingCapabilities();const queryClient=useQueryClient();
  const [model,setModel]=useState("");const [prompt,setPrompt]=useState("");
  const [requestId,setRequestId]=useState<string|null>(null);
  const inference=useMutation({mutationFn:async(id:string)=>z.object({text:z.string()}).parse(await accountingOwnerRequest(caps.scope,getAiServiceBaseUrl(),"/api/v1/ai/inference","POST",
    {model,prompt,max_tokens:128,request_id:id,billing_mode:"none"})),
    onSuccess:()=>{void queryClient.invalidateQueries({queryKey:["accounting"]});}});
  return <section className="space-y-4"><h1>Inference</h1><AccountingOverview />
    <label>Model<input value={model} disabled={inference.isPending} onChange={e=>{setModel(e.target.value);setRequestId(null);inference.reset();}} /></label>
    <label>Prompt<textarea value={prompt} disabled={inference.isPending} onChange={e=>{setPrompt(e.target.value);setRequestId(null);inference.reset();}} /></label>
    <button disabled={!caps.scope.enabled || !caps.data?.units.includes("tokens") || !caps.data.operations.includes("reserve") || !model || !prompt || inference.isPending || inference.isSuccess}
      onClick={()=>{const id=requestId??crypto.randomUUID();setRequestId(id);inference.mutate(id);}}>Run inference</button>
    {inference.isError && <p role="alert">Inference was refused or its result is unavailable. Retry preserves the request ID.</p>}
    {inference.isSuccess && <div><p role="status">Inference complete. Usage refreshed.</p><pre aria-label="Inference result">{inference.data.text}</pre></div>}
  </section>;
}
