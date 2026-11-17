import { consentResult, type Consent, type Draft, previewFeedback } from "./feedback-contract";
export type View={enabled:boolean; busy:boolean; consent:Consent|null; preview:Draft|null; message:string; uncertain:boolean};
type Transport=(input:Record<string,unknown>)=>Promise<unknown>;
export class FeedbackClient {
  view:View={enabled:false,busy:false,consent:null,preview:null,message:"",uncertain:false};
  private generation=0; private disposed=false; private pendingEnable:number|null=null;
  private uncertainEnableBase:number|null=null;
  private withdrawalRequested=false;
  private attempt:{id:string;draft:Draft;revision:number}|null=null;
  constructor(private tenant:string,private transport:Transport,private changed:(view:View)=>void){}
  private update(change:Partial<View>){this.view={...this.view,...change};if(!this.disposed)this.changed(this.view);}
  private call(input:Record<string,unknown>){return this.transport({...input,tenant_id:this.tenant,...(input.action!=="read"?{scope:this.view.consent?.scope}:{})});}
  async load(){try{const consent=consentResult.parse(await this.call({action:"read"}));if(!this.disposed)this.update({consent});}catch{this.update({message:"Feedback is unavailable for this account and workspace."});}}
  async enable(){
    if(this.disposed || this.view.busy || !this.view.consent)return;
    this.withdrawalRequested=false;
    const revision=this.view.consent.revision, generation=++this.generation;
    this.pendingEnable=revision;this.update({busy:true,message:""});
    try {
      const consent=consentResult.parse(await this.call({action:"consent",enabled:true,expected_revision:revision}));
      if(!consent.enabled || consent.scope!==this.view.consent?.scope || consent.revision<revision)throw Error();
      if(this.withdrawalRequested){await this.disableRemote(consent.revision);return;}
      if(this.disposed || generation!==this.generation)return;
      this.uncertainEnableBase=null;
      this.update({enabled:true,consent,message:"Human reports are enabled. Other telemetry choices are unchanged."});
    } catch {this.uncertainEnableBase=revision;if(!this.disposed)this.update({message:generation===this.generation?"Consent was not confirmed. Reports remain stopped locally.":"Reports stopped locally. Remote withdrawal is not confirmed."});}
    finally {this.pendingEnable=null;this.update({busy:false});}
  }
  prepare(draft:Draft){if(!this.view.enabled || this.view.busy || this.attempt)return;this.update({preview:previewFeedback(draft),message:""});}
  edit(){if(this.view.busy || this.attempt)return;this.update({preview:null});}
  async send(draft:Draft,confirmed:boolean){
    if(this.disposed || !this.view.enabled || this.view.busy || !this.view.consent || !this.view.preview || !confirmed)return;
    if(JSON.stringify(draft)!==JSON.stringify(this.view.preview))return;
    const clean=previewFeedback(draft);
    if(JSON.stringify(clean)!==JSON.stringify(draft) || draft.title.length<4 || draft.body.length<10){this.update({preview:clean,message:"Review the updated preview and confirm again."});return;}
    if(this.attempt && JSON.stringify(this.attempt.draft)!==JSON.stringify(draft))return;
    this.attempt??={id:crypto.randomUUID(),draft:{...draft},revision:this.view.consent.revision};
    const attempt=this.attempt,generation=this.generation;this.update({busy:true,message:""});
    try {
      const result=await this.call({action:"submit",request_id:attempt.id,consent_revision:attempt.revision,...attempt.draft,preview_confirmed:true}) as {state?:string};
      if(!["pending","duplicate","spam","accepted","rejected","publishing","published","unknown"].includes(result?.state??""))throw Error();
      if(generation!==this.generation || this.disposed)return;
      this.attempt=null;this.update({preview:null,uncertain:false,message:result.state==="pending"?"Sent to intake for human review.":["duplicate","spam"].includes(result.state!)?"Intake filtered this report as duplicate or spam.":"Intake confirms this report was received and review has progressed. This form does not create GitHub issues."});
    } catch {if(generation===this.generation && !this.disposed)this.update({uncertain:true,message:"The send outcome is unknown. Retry only this same report, or stop human reports."});}
    finally {if(generation===this.generation)this.update({busy:false});}
  }
  private async disableRemote(revision:number){
    const consent=consentResult.parse(await this.call({action:"consent",enabled:false,expected_revision:revision}));
    if(consent.enabled || consent.scope!==this.view.consent?.scope || consent.revision<revision)throw Error();
    this.uncertainEnableBase=null;
    this.update({consent,message:"Human reports stopped locally and withdrawn at intake. Existing reports retain their stated limits."});
  }
  async withdraw(){
    ++this.generation;this.withdrawalRequested=true;this.attempt=null;
    this.update({enabled:false,preview:null,uncertain:false,busy:true,message:"Reports stopped locally. Synchronizing withdrawal…"});
    // A pending grant must finish first; enable() then withdraws that exact
    // revision. Never allow a late grant response to turn local collection on.
    if(this.pendingEnable!==null)return;
    try {
      const consent=consentResult.parse(await this.call({action:"read"}));
      if(!this.view.consent)this.update({consent});
      if(consent.scope!==this.view.consent?.scope)throw Error();
      if(this.uncertainEnableBase!==null && consent.revision<=this.uncertainEnableBase)throw Error();
      await this.disableRemote(consent.revision);
    } catch {this.update({message:"Reports stopped locally. Remote withdrawal is not confirmed; retry withdrawal."});}
    finally{this.update({busy:false});}
  }
  dispose(){this.disposed=true;++this.generation;this.attempt=null;this.view={...this.view,enabled:false,preview:null};}
}
export async function feedbackTransport(input:Record<string,unknown>):Promise<unknown>{
  const result=await fetch("/api/feedback",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(input),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000)});
  if(!result.ok)throw Error("Feedback unavailable");
  return result.json();
}
