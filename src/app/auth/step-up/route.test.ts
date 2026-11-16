import { expect, it, vi } from "vitest";
import { GET } from "./route";
const signIn = vi.hoisted(() => vi.fn());
vi.mock("@/auth", () => ({ signIn }));
it("forces full issuer authentication even with an existing portal session", async () => {
 await GET(new Request("https://portal.test.hyperme.sh/auth/step-up"));
 expect(signIn).toHaveBeenCalledWith("keycloak", { redirectTo: "/dashboard/hypermesh/host/payouts" }, { prompt: "login", max_age: "0", acr_values: "2" });
});
