import { render,screen } from "@testing-library/react";
import { afterEach,expect,it,vi } from "vitest";
import OperatorLayout from "./layout";
vi.mock("@/components/tenant-switcher",()=>({TenantSwitcher:()=> <p>Current authority selector</p>}));
afterEach(()=>vi.unstubAllEnvs());
it("offers current scope selection directly on operator deep links in configured mode",()=>{
  vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED","true");
  render(<OperatorLayout><p>Checking administration access</p></OperatorLayout>);
  expect(screen.getByText("Current authority selector")).toBeInTheDocument();
  expect(screen.getByText("Checking administration access")).toBeInTheDocument();
});
