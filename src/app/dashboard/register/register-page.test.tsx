import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RegisterPage } from "./register-page";

const owner = vi.hoisted(() => ({id:"person",first_name:"Test",last_name:"Owner",email:"owner@example.test"}));
vi.mock("@/hooks/use-account-me", () => ({useAccountMe:()=>({data:owner})}));
vi.mock("@/lib/portal-fetch", () => ({userServiceFetch:vi.fn().mockResolvedValue({})}));
afterEach(()=>{cleanup();vi.unstubAllEnvs();});

it.each([
 ["false", "Continue to Hypermesh", "/dashboard/hypermesh/enroll"],
 ["true", "Verify contact details", "/dashboard/register/verification"],
])("routes saved registration with verification enabled=%s",async(flag,label,path)=>{
 vi.stubEnv("NEXT_PUBLIC_VERIFICATION_ENABLED",flag);
 render(<RegisterPage/>);
 fireEvent.click(screen.getByRole("button",{name:"Save registration"}));
 const link = await screen.findByRole("link",{name:label});
 expect(link.getAttribute("href")).toBe(path);
});
