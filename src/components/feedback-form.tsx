"use client";
import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useTenant } from "@/lib/tenant-context";
import { FeedbackClient, feedbackTransport, type View } from "@/lib/feedback-client";
import { type Draft } from "@/lib/feedback-contract";
const blank:Draft={category:"bug",title:"",body:""};
export function FeedbackForm(){
  const {data:session,status}=useSession();const {tenantId}=useTenant();
  if(status!=="authenticated" || !session?.accountSubject || session.authError || !tenantId)return <p>Sign in and choose a workspace to send feedback.</p>;
  return <ScopedFeedback key={`${session.accountSubject}:${tenantId}:${session.accessToken}`} tenant={tenantId}/>;
}
export function ScopedFeedback({tenant}:{tenant:string}){
  const [view,setView]=useState<View>({enabled:false,busy:false,consent:null,preview:null,message:"",uncertain:false});
  const [draft,setDraft]=useState<Draft>(blank);const [confirmed,setConfirmed]=useState(false);
  const client=useRef<FeedbackClient|null>(null);
  useEffect(()=>{const current=new FeedbackClient(tenant,feedbackTransport,setView);client.current=current;void current.load();return()=>{current.dispose();client.current=null;};},[tenant]);
  const preview=view.preview;
  function change(next:Draft){setConfirmed(false);if(preview)client.current?.edit();setDraft(next);}
  function stop(){setDraft(blank);setConfirmed(false);void client.current?.withdraw();}
  return <section className="space-y-5" aria-label="Human reports">
    <p>Share a bug or feature request with the Hypermesh team. Human reports are optional and separate from crash reporting and other telemetry.</p>
    <p>Only the preview you confirm goes to our Spanopticon intake for filtering and human review. A reviewer may publish approved feedback to the configured GitHub repository. Never include personal details, passwords, prompts, file contents or confidential information. No files, clipboard, conversation or diagnostics are attached.</p>
    <p>Reports are kept for up to 180 days; closure shortens this to 90 days after closure. Spam, duplicate and rejected reports expire after seven days. Consent history may remain for 24 months. Withdrawal stops future reports; it does not delete existing reports. For access or deletion, contact <a href="mailto:legal@hyperme.sh" className="underline">legal@hyperme.sh</a> or see <a href="/privacy-requests" className="underline">Privacy requests</a>.</p>
    {!view.enabled && <button type="button" className="rounded border px-4 py-2" disabled={view.busy || !view.consent} onClick={()=>void client.current?.enable()}>Enable human reports</button>}
    {!view.enabled && <button type="button" disabled={view.busy} className="ml-2 rounded border px-4 py-2" onClick={()=>void client.current?.load()}>Check availability again</button>}
    <button type="button" className="ml-2 rounded border px-4 py-2" onClick={stop}>Stop human reports / retry withdrawal</button>
    {view.enabled && <form className="space-y-4" onSubmit={event=>{event.preventDefault();setConfirmed(false);client.current?.prepare(draft);}}>
      <label className="block">Report type<select className="block rounded border p-2" value={draft.category} disabled={view.busy || view.uncertain} onChange={e=>change({...draft,category:e.target.value as Draft["category"]})}><option value="bug">Bug report</option><option value="feature">Feature request</option></select></label>
      <label className="block">Title<input className="block w-full rounded border p-2" value={draft.title} minLength={4} maxLength={160} required disabled={view.busy || view.uncertain} onChange={e=>change({...draft,title:e.target.value})}/></label>
      <label className="block">Description<textarea className="block min-h-40 w-full rounded border p-2" value={draft.body} minLength={10} maxLength={4000} required disabled={view.busy || view.uncertain} onChange={e=>change({...draft,body:e.target.value})}/></label>
      <button type="submit" className="rounded border px-4 py-2" disabled={view.busy || view.uncertain}>Prepare local preview</button>
    </form>}
    {view.enabled && preview && <section className="space-y-3 rounded border p-4" aria-label="Local preview">
      <h2 className="text-lg font-semibold">Review before sending</h2>
      <p>Known private patterns were removed locally. This cannot identify every personal detail. Edit the form and prepare a new preview if anything should be removed.</p>
      <h3>{preview.title}</h3><p className="whitespace-pre-wrap break-words">{preview.body}</p>
      <label className="block"><input type="checkbox" checked={confirmed} disabled={view.busy} onChange={e=>setConfirmed(e.target.checked)}/> I reviewed this preview and want to send exactly this report.</label>
      <button type="button" className="rounded border px-4 py-2" disabled={!confirmed || view.busy} onClick={()=>{setDraft(preview);setConfirmed(false);void client.current?.send(preview,confirmed);}}>{view.uncertain?"Retry same report":"Send report"}</button>
    </section>}
    {view.busy && <p role="status">Working…</p>}
    {view.message && <p role="status">{view.message}</p>}
  </section>;
}
