import { defineConfig, devices } from "@playwright/test";
import { readFileSync } from "node:fs";
import { requireAccountingContext } from "./accounting-context.mjs";
requireAccountingContext(process.env);
const fixture=JSON.parse(readFileSync(process.env.PORTAL_ACCOUNTING_BROWSER_FILE!,"utf8"));
export default defineConfig({testDir:".",testMatch:"accounting.spec.ts",workers:1,fullyParallel:false,retries:0,forbidOnly:true,timeout:120000,
 use:{...devices["Desktop Chrome"],baseURL:fixture.origin,ignoreHTTPSErrors:true,trace:"off",screenshot:"off"},reporter:"junit"});
