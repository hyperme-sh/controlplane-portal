import { afterEach, describe, expect, it, vi } from "vitest";
import { PUBLIC_CONFIG_ELEMENT_ID, publicSetting, serializePublicConfig, usesHostedBuyerCheckout } from "./public-runtime-config";
import { getPaymentServiceBaseUrl, getUserServiceBaseUrl } from "./service-urls";
import { chatCompletionsUrl } from "./hypermesh-chat";

afterEach(() => { document.getElementById(PUBLIC_CONFIG_ELEMENT_ID)?.remove(); vi.unstubAllEnvs(); });

function install(text: string) {
  document.getElementById(PUBLIC_CONFIG_ELEMENT_ID)?.remove();
  const script = document.createElement("script");
  script.type = "application/json";
  script.id = PUBLIC_CONFIG_ELEMENT_ID;
  script.textContent = text;
  document.body.appendChild(script);
}

describe("deployment public configuration", () => {
  it("uses deployment settings rather than stale build values, including late module reads", () => {
    vi.stubEnv("NEXT_PUBLIC_CPEDGE_URL", "https://build.invalid");
    for (const stage of ["test", "production"]) {
      install(JSON.stringify({ NEXT_PUBLIC_CPEDGE_URL: `https://api.${stage}.example`,
        NEXT_PUBLIC_HYPERMESH_CHAT_URL: `https://chat.${stage}.example` }));
      expect(getUserServiceBaseUrl()).toBe(`https://api.${stage}.example`);
      expect(chatCompletionsUrl()).toBe(`https://chat.${stage}.example/v1/chat/completions`);
    }
  });
  it("blocks hosted Payment routing in the internal quota install", () => {
    const payment = "https://payment.example";
    const edge = "https://api.example";
    const settings = {
      NEXT_PUBLIC_CPEDGE_URL: edge, NEXT_PUBLIC_PAYMENT_SERVICE_URL: payment,
      NEXT_PUBLIC_HYPERMESH_CHECKOUT_BUYER_USE: "true",
    };
    install(JSON.stringify({ ...settings, NEXT_PUBLIC_PORTAL_INSTALL_MODE: "internal" }));
    expect(() => getPaymentServiceBaseUrl()).toThrow("Hosted payment is disabled");
    expect(getUserServiceBaseUrl()).toBe(edge);
    expect(usesHostedBuyerCheckout()).toBe(false);
    install(JSON.stringify(settings));
    expect(getPaymentServiceBaseUrl()).toBe(payment);
    expect(usesHostedBuyerCheckout()).toBe(true);
  });

  it("does not resurrect a build value when a deployment omits or clears it", () => {
    vi.stubEnv("NEXT_PUBLIC_SSO_PROVIDERS", "github");
    install("{}");
    expect(publicSetting("NEXT_PUBLIC_SSO_PROVIDERS")).toBeUndefined();
    install('{"NEXT_PUBLIC_SSO_PROVIDERS":""}');
    expect(publicSetting("NEXT_PUBLIC_SSO_PROVIDERS")).toBe("");
  });
  it("exports only approved public keys and cannot close the HTML data element", () => {
    vi.stubEnv("AUTH_SECRET", "server-secret-must-not-leak");
    vi.stubEnv("NEXT_PUBLIC_UNAPPROVED_SECRET", "unapproved-must-not-leak");
    vi.stubEnv("NEXT_PUBLIC_SSO_PROVIDERS", '</script><script>alert("bad")</script>');
    const serialized = serializePublicConfig();
    expect(serialized).not.toContain("must-not-leak");
    expect(serialized).not.toContain("<");
    expect(JSON.parse(serialized).NEXT_PUBLIC_SSO_PROVIDERS).toContain("</script>");
  });
});

it("exports the Conductor display switch without exporting assignment or credentials", () => {
  vi.stubEnv("NEXT_PUBLIC_CONDUCTOR_READ_ENABLED", "true");
  vi.stubEnv("PORTAL_CONDUCTOR_READ_ENABLED", "true");
  vi.stubEnv("PORTAL_CONDUCTOR_READ_BINDINGS", "private-binding");
  vi.stubEnv("PORTAL_CONDUCTOR_PROXY_TOKEN_TEST", "private-token");
  const config = serializePublicConfig();
  expect(JSON.parse(config).NEXT_PUBLIC_CONDUCTOR_READ_ENABLED).toBe("true");
  expect(config).not.toContain("private-");
  expect(JSON.parse(config)).not.toHaveProperty("PORTAL_CONDUCTOR_READ_ENABLED");
});

it("exports only the reload display switch, never its permission or credential", () => {
  vi.stubEnv("NEXT_PUBLIC_CONDUCTOR_RELOAD_ENABLED", "true");
  vi.stubEnv("PORTAL_CONDUCTOR_RELOAD_ENABLED", "true");
  vi.stubEnv("PORTAL_CONDUCTOR_RELOAD_BINDINGS", "private-assignment");
  vi.stubEnv("PORTAL_CONDUCTOR_RELOAD_TOKEN_TEST", "private-reload-secret");
  const config = serializePublicConfig();
  expect(JSON.parse(config).NEXT_PUBLIC_CONDUCTOR_RELOAD_ENABLED).toBe("true");
  expect(config).not.toContain("private-");
  expect(JSON.parse(config)).not.toHaveProperty("PORTAL_CONDUCTOR_RELOAD_ENABLED");
});
