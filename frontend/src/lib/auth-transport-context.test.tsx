import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AuthTransportProvider, useAuthTransport } from "./auth-transport-context";

function ChangeModes() {
  const auth = useAuthTransport();
  return <button onClick={() => {
    auth.setMode("api_key");
    auth.setApiKey("legacy");
    auth.setM2mAccessToken("legacy");
  }}>{auth.mode}</button>;
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); sessionStorage.clear(); });

it("clears the old cookie on mount and never sets it on credential changes", () => {
  document.cookie = "panopticon_transport=api_key; path=/";
  const writes = vi.spyOn(document, "cookie", "set");
  render(<AuthTransportProvider><ChangeModes /></AuthTransportProvider>);
  expect(document.cookie).not.toContain("panopticon_transport");
  expect(writes).toHaveBeenCalledTimes(1);
  expect(writes).toHaveBeenCalledWith("panopticon_transport=; path=/; max-age=0; SameSite=Lax");
  fireEvent.click(screen.getByRole("button", { name: "oidc" }));
  expect(writes).toHaveBeenCalledTimes(1);
  expect(sessionStorage.getItem("panopticon.auth_mode")).toBe("oidc");
  expect(sessionStorage.getItem("panopticon.api_key_plaintext")).toBeNull();
  expect(sessionStorage.getItem("panopticon.m2m_access_token")).toBeNull();
});
