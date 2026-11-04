import { afterEach, describe, expect, it, vi } from "vitest";
import { PUBLIC_CONFIG_ELEMENT_ID, publicSetting, serializePublicConfig } from "./public-runtime-config";
import { getUserServiceBaseUrl } from "./service-urls";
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
