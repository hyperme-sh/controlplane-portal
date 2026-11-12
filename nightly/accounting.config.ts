import { defineConfig, devices } from "@playwright/test";
import { readFileSync } from "node:fs";
if(process.env.GITHUB_EVENT_NAME!=="schedule" || process.env.NIGHTLY_SUITE!=="portal-accounting-browser") throw new Error("Scheduled accounting fixture required");
const fixture=JSON.parse(readFileSync(process.env.PORTAL_ACCOUNTING_BROWSER_FILE!,"utf8"));
export default defineConfig({testDir:".",testMatch:"accounting.spec.ts",workers:1,fullyParallel:false,retries:0,forbidOnly:true,timeout:120000,
 use:{...devices["Desktop Chrome"],baseURL:fixture.origin,ignoreHTTPSErrors:true,trace:"off",screenshot:"off"},reporter:"junit"});
