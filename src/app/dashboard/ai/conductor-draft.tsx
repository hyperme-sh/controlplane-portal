"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useTenantSession } from "@/components/tenant-session-context";
import { publicSetting } from "@/lib/public-runtime-config";
import { storedConductorDraft } from "@/lib/conductor-draft-client";
import { validationMessage } from "@/lib/conductor-validation";

export function ConductorDraft({ getDraft, onLoad, editVersion, onReject }: {getDraft:()=>string;onLoad:(text:string)=>void;editVersion:()=>number;onReject?:(field:string)=>void}) {
 const tenant=useTenantSession();
 const [known,setKnown]=useState(false),[revision,setRevision]=useState<string|null>(null),[loaded,setLoaded]=useState<string|null>(null);
 const [message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const generation=useRef(0),active=useRef<AbortController|null>(null);
 useEffect(()=>{generation.current++;active.current?.abort();active.current=null;setKnown(false);setRevision(null);setLoaded(null);setMessage("");setBusy(false);
  return()=>{generation.current++;active.current?.abort();};
 },[tenant.accessToken,tenant.tokenKind,tenant.switching,tenant.switchError]);
 async function perform(save:boolean) {
  if(active.current || save&&!known)return;
  let recipe="";if(save){try{recipe=getDraft();}catch{setMessage("Correct the draft fields before saving. Your edits are unchanged.");return;}}
  const version=++generation.current,edits=editVersion(),controller=new AbortController();active.current=controller;setBusy(true);setMessage("");
  const timer=setTimeout(()=>controller.abort(),15000);
  try {
   const result=await storedConductorDraft(controller.signal,save?{action:"save",expected_revision:revision,recipe}:{action:"read"});
   if(version!==generation.current)return;
   if(result.outcome==="loaded"){setRevision(result.revision);setLoaded(result.recipe);setKnown(true);setMessage(result.recipe===null?"No saved draft. You can save your editor draft.":"Saved draft read. Your editor is unchanged; choose Use saved draft to replace its contents.");}
   else if(result.outcome==="saved"){setRevision(result.revision);setLoaded(recipe);setKnown(true);setMessage(edits===editVersion()?"Draft saved. Nothing was activated or reloaded.":"Submitted draft saved. Your newer edits remain unsaved.");}
   else if(result.outcome==="conflict"){setKnown(false);setLoaded(null);setMessage("Another save changed the revision. Your edits are unchanged. Read the saved draft before deciding what to save.");}
   else { onReject?.(result.field); setMessage(validationMessage(result.field)+" Your edits are unchanged."); }
  }catch{if(version===generation.current){setKnown(false);setLoaded(null);setMessage(save?"Save outcome is unknown and may have completed. Your edits are unchanged. Read the saved draft before another save.":"Saved draft is unavailable. Your edits are unchanged.");}}
  finally{clearTimeout(timer);if(version===generation.current){active.current=null;setBusy(false);}}
 }
 if(publicSetting("NEXT_PUBLIC_CONDUCTOR_DRAFT_ENABLED")!=="true")return null;
 const disabled=busy||tenant.tokenKind!=="tenant_session"||!tenant.accessToken||tenant.switching||!!tenant.switchError;
 return <section aria-label="Saved organization recipe" className="space-y-3 border rounded p-4">
  <h3 className="font-medium">Saved organization recipe</h3>
  <p>Read the current revision before saving. Saving does not activate a recipe or change a running task.</p>
  <Button type="button" variant="outline" disabled={disabled} onClick={()=>perform(false)}>Read saved draft</Button>{" "}
  <Button type="button" disabled={disabled||!known} onClick={()=>perform(true)}>Save editor draft</Button>{" "}
  <Button type="button" variant="outline" disabled={disabled||loaded===null} onClick={()=>{if(loaded!==null){try{onLoad(loaded);setMessage("Saved draft loaded into the editor. Nothing was activated.");}catch{setMessage("The saved draft cannot be loaded. Your edits are unchanged.");}}}}>Use saved draft (replace edits)</Button>
  {known&&<p className="break-all">Saved revision: {revision??"Not created"}</p>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
