import {describe,expect,it,vi} from "vitest";
import {FeedbackClient} from "./feedback-client";
import {NOTICE,PURPOSE} from "./feedback-contract";
const consent=(enabled=false,revision=0)=>({enabled,revision,notice:NOTICE,purpose:PURPOSE,scope:"a".repeat(64)});
const draft={category:"bug" as const,title:"Menu closes",body:"The menu closes before I can select an item."};
function deferred(){let resolve!:(value:unknown)=>void;let reject!:(value:unknown)=>void;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
async function enabled(transport=vi.fn().mockResolvedValueOnce(consent()).mockResolvedValueOnce(consent(true,1))){
  const changed=vi.fn(),client=new FeedbackClient("tenant",transport,changed);await client.load();await client.enable();return {client,transport,changed};
}
describe("feedback consent and send state",()=>{
  it("never prepares or sends without explicit local opt-in, even when remote consent is enabled",async()=>{
    const transport=vi.fn().mockResolvedValue(consent(true,4));const client=new FeedbackClient("tenant",transport,vi.fn());await client.load();client.prepare(draft);await client.send(draft,true);expect(client.view.enabled).toBe(false);expect(client.view.preview).toBeNull();expect(transport).toHaveBeenCalledTimes(1);
  });
  it("previews locally and only sends the confirmed minimized text",async()=>{
    const {client,transport}=await enabled();client.prepare({...draft,body:"Menu problem private@example.com"});expect(transport).toHaveBeenCalledTimes(2);expect(client.view.preview?.body).not.toContain("private@example.com");
    await client.send(client.view.preview!,false);expect(transport).toHaveBeenCalledTimes(2);
    transport.mockResolvedValue({state:"pending"});await client.send(client.view.preview!,true);expect(transport.mock.lastCall?.[0].body).toBe("Menu problem [removed email]");expect(client.view.preview).toBeNull();
  });
  it("retains exact bytes and key for an explicit uncertain retry",async()=>{
    const {client,transport}=await enabled();client.prepare(draft);transport.mockRejectedValueOnce(Error("private error"));await client.send(draft,true);const first=transport.mock.lastCall?.[0];expect(client.view.uncertain).toBe(true);client.prepare({...draft,title:"new report"});expect(client.view.preview).toEqual(draft);
    transport.mockResolvedValueOnce({state:"pending"});await client.send(draft,true);expect(transport.mock.lastCall?.[0]).toEqual(first);expect(client.view.uncertain).toBe(false);expect(client.view.message).not.toContain("private error");
  });
  it("withdraws immediately during a send and ignores the late result",async()=>{
    const {client,transport}=await enabled();client.prepare(draft);const pending=deferred();transport.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(consent(true,1)).mockResolvedValueOnce(consent(false,2));
    const send=client.send(draft,true),withdraw=client.withdraw();expect(client.view.enabled).toBe(false);expect(client.view.preview).toBeNull();await withdraw;pending.resolve({state:"pending"});await send;
    expect(client.view.message).toContain("withdrawn");expect(client.view.enabled).toBe(false);await client.send(draft,true);expect(transport).toHaveBeenCalledTimes(5);
  });
  it("a late opt-in is withdrawn at its returned revision and cannot reopen collection",async()=>{
    const transport=vi.fn().mockResolvedValueOnce(consent());const client=new FeedbackClient("tenant",transport,vi.fn());await client.load();const pending=deferred();transport.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(consent(false,2));const enabling=client.enable();await client.withdraw();expect(client.view.enabled).toBe(false);pending.resolve(consent(true,1));await enabling;
    expect(transport.mock.lastCall?.[0]).toMatchObject({action:"consent",enabled:false,expected_revision:1});expect(client.view.enabled).toBe(false);expect(client.view.message).toContain("withdrawn");
  });
  it("does not claim withdrawal when an opt-in outcome is unknown",async()=>{
    const transport=vi.fn().mockResolvedValueOnce(consent());const client=new FeedbackClient("tenant",transport,vi.fn());await client.load();const pending=deferred();transport.mockReturnValueOnce(pending.promise);const enabling=client.enable();await client.withdraw();pending.reject(Error("uncertain"));await enabling;expect(client.view.enabled).toBe(false);expect(client.view.message).toContain("not confirmed");
  });
  it("does not treat an old revision as proof an uncertain grant was withdrawn",async()=>{
    const transport=vi.fn().mockResolvedValueOnce(consent()).mockRejectedValueOnce(Error("unknown"));
    const client=new FeedbackClient("tenant",transport,vi.fn());await client.load();await client.enable();
    transport.mockResolvedValueOnce(consent(false,0));await client.withdraw();
    expect(client.view.message).toContain("not confirmed");expect(transport).toHaveBeenCalledTimes(3);
    transport.mockResolvedValueOnce(consent(true,1)).mockResolvedValueOnce(consent(false,2));await client.withdraw();
    expect(client.view.message).toContain("withdrawn");expect(transport.mock.lastCall?.[0]).toMatchObject({enabled:false,expected_revision:1});
  });
  it("finishes an explicit withdrawal after unmount without updating the old UI",async()=>{
    const transport=vi.fn().mockResolvedValueOnce(consent()),changed=vi.fn();const client=new FeedbackClient("tenant",transport,changed);await client.load();
    const pending=deferred();transport.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(consent(false,2));
    const enabling=client.enable();await client.withdraw();client.dispose();const count=changed.mock.calls.length;pending.resolve(consent(true,1));await enabling;
    expect(transport.mock.lastCall?.[0]).toMatchObject({enabled:false,expected_revision:1});expect(changed).toHaveBeenCalledTimes(count);
  });
  it("allows a new explicit opt-in after a failed request without claiming withdrawal",async()=>{
    const transport=vi.fn().mockResolvedValueOnce(consent()).mockRejectedValueOnce(Error("not sent"));const client=new FeedbackClient("tenant",transport,vi.fn());await client.load();await client.enable();
    transport.mockResolvedValueOnce(consent(false,0));await client.withdraw();expect(client.view.message).toContain("not confirmed");
    transport.mockResolvedValueOnce(consent(true,1));await client.enable();expect(client.view.enabled).toBe(true);expect(transport.mock.lastCall?.[0]).toMatchObject({enabled:true,expected_revision:0});
  });
  it("accepts an idempotent retry after a reviewer has progressed the report",async()=>{
    const {client,transport}=await enabled();client.prepare(draft);transport.mockRejectedValueOnce(Error("lost response"));await client.send(draft,true);const first=transport.mock.lastCall?.[0];
    transport.mockResolvedValueOnce({state:"published"});await client.send(draft,true);expect(transport.mock.lastCall?.[0]).toEqual(first);expect(client.view.uncertain).toBe(false);expect(client.view.message).toContain("review has progressed");
  });
  it("disposal removes preview/retry state and ignores late completion",async()=>{
    const {client,transport,changed}=await enabled();client.prepare(draft);const pending=deferred();transport.mockReturnValueOnce(pending.promise);const send=client.send(draft,true);client.dispose();const count=changed.mock.calls.length;pending.resolve({state:"pending"});await send;expect(changed).toHaveBeenCalledTimes(count);expect(client.view.preview).toBeNull();expect(client.view.enabled).toBe(false);
  });
});
