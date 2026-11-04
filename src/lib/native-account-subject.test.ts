import { describe, expect, it } from "vitest";
import { bindNativeAccountSubject, enforceNativeAccountSubject } from "./native-account-subject";

const account = { provider: "keycloak", type: "oidc" as const, providerAccountId: "native-person" };
describe("native account UI binding", () => {
  it("binds the verified provider subject and preserves Auth.js's separate UUID", () => {
    const token = bindNativeAccountSubject({ sub: "authjs-user-uuid" }, account, { sub: "native-person" });
    expect(token.sub).toBe("authjs-user-uuid");
    expect(token.accountSubject).toBe("native-person");
    expect(bindNativeAccountSubject(token, null, undefined).accountSubject).toBe("native-person");
  });
  it("does not infer native subjects from older session cookies or email", () => {
    expect(bindNativeAccountSubject({ sub: "authjs-user-uuid", email: "person@example.com" }, null, undefined).accountSubject).toBeUndefined();
  });
  it.each([undefined, {}, { sub: "someone-else" }, { sub: "" }, { sub: 1 }])("rejects missing or conflicting provider bindings", profile => {
    expect(bindNativeAccountSubject({ accountSubject: "previous-person" }, account, profile).accountSubject).toBeUndefined();
  });
});

it("rejects a refreshed token for another native account", () => {
  const original = { accountSubject: "original-person", accessToken: "h." + Buffer.from(JSON.stringify({ sub: "original-person" })).toString("base64url") + ".s", refreshToken: "private-refresh" };
  expect(enforceNativeAccountSubject(original).accessToken).toBe(original.accessToken);
  const switched = { ...original, accessToken: "h." + Buffer.from(JSON.stringify({ sub: "different-person" })).toString("base64url") + ".s" };
  expect(enforceNativeAccountSubject(switched)).toMatchObject({ authError: "SignInRequired" });
  expect(enforceNativeAccountSubject(switched).accessToken).toBeUndefined();
  expect(enforceNativeAccountSubject(switched).refreshToken).toBeUndefined();
});
