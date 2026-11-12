import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
const fixture=JSON.parse(readFileSync(process.env.PORTAL_ACCOUNTING_BROWSER_FILE!,"utf8"));
async function control(page:Page,body:object){
 const response=await page.request.post(fixture.endpoint+"/fixture/control",{headers:{Authorization:"Bearer "+fixture.control},data:body});
 expect(response.status()).toBe(200);
}
async function select(page:Page,path:string,org=fixture.organization_ids[0]){
 await page.goto(path);
 const selector=page.getByRole("combobox",{name:"Current scope"});
 await expect(selector).toBeEnabled();await selector.selectOption(org);
 await expect(page.getByRole("region",{name:"Accounting quotas"})).toBeVisible();
}
async function used(page:Page,label:string,value:string){
 await expect(page.getByRole("row").filter({has:page.getByRole("rowheader",{name:label,exact:true})}).getByRole("cell").last()).toHaveText(value);
}
test.beforeEach(async({page,context})=>{
 await context.addCookies([{name:"authjs.session-token",value:fixture.cookie,url:fixture.origin,httpOnly:true,sameSite:"Lax"}]);
 await control(page,{reset:true,mode:"internal"});
});
for(const mode of ["internal","none","http"]){
 test("organization-"+mode,async({page})=>{
  await control(page,{reset:true,mode});
  await select(page,"/dashboard/ai");
  if(mode==="none")await expect(page.getByRole("cell",{name:"9223372036854775807",exact:true}).first()).toBeVisible();
  await page.getByLabel("Model",{exact:true}).fill("fixture-model");await page.getByLabel("Prompt",{exact:true}).fill("Fixture prompt");
  await page.getByRole("button",{name:"Run inference"}).click();await expect(page.getByLabel("Inference result")).toHaveText("Fixture inference result");await used(page,"tokens","12");
  await select(page,"/dashboard/marketplace");await page.getByRole("button",{name:"Purchase Fixture listing"}).click();
  await expect(page.getByRole("status")).toHaveText("Purchase complete. Content access authorized.");await used(page,"access","1");
  await select(page,"/dashboard/hypermesh/renter/checkout/"+fixture.catalog_id);
  await page.getByRole("radio",{name:"Fixture host",exact:true}).check();await page.getByRole("button",{name:"Reserve lease",exact:true}).click();
  await expect(page.getByText("Lease reserved. Organization usage refreshed.")).toBeVisible();await used(page,"Lease hours","1 h");
  await page.getByRole("combobox",{name:"Current scope"}).selectOption(fixture.organization_ids[1]);
  await expect(page.getByText("Lease reserved. Organization usage refreshed.")).toBeHidden();
  await used(page,"tokens","0");await used(page,"access","0");await used(page,"Lease hours","0 h");
 });
}
test("authority-refusal",async({page,browser})=>{
 const anonymous=await browser.newContext({ignoreHTTPSErrors:true});
 try{const response=await anonymous.request.post(fixture.origin+"/api/accounting",{headers:{Authorization:"Bearer invalid"},data:{tenant_id:fixture.tenant_id,organization_id:fixture.organization_ids[0],operation:"capabilities"}});expect(response.status()).toBe(401);}finally{await anonymous.close();}
 await control(page,{revoked:true});await page.goto("/dashboard/ai");
 const selector=page.getByRole("combobox",{name:"Current scope"});await expect(selector).toBeEnabled();await selector.selectOption(fixture.organization_ids[0]);
 await expect(page.getByText("Quotas are unavailable.",{exact:false})).toBeVisible();await expect(page.getByRole("button",{name:"Run inference"})).toBeDisabled();
});
test("backend-outage",async({page})=>{
 await control(page,{outage:true});await page.goto("/dashboard/ai");const selector=page.getByRole("combobox",{name:"Current scope"});await expect(selector).toBeEnabled();await selector.selectOption(fixture.organization_ids[0]);
 await expect(page.getByText("Quotas are unavailable.",{exact:false})).toBeVisible();await expect(page.getByRole("button",{name:"Run inference"})).toBeDisabled();
 await control(page,{outage:false});await page.getByRole("button",{name:"Retry quotas"}).click();await expect(page.getByRole("region",{name:"Accounting quotas"})).toBeVisible();
});
test("unsupported-hosted",async({page})=>{
 await select(page,"/dashboard/hypermesh/host/payouts");await expect(page.getByText("Hosted checkout and settlement are not available for this organization.")).toBeVisible();
 await expect(page.getByRole("link",{name:"Open hosted payments"})).toHaveCount(0);
});
