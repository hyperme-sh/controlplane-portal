import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AuthTransportProvider, useAuthTransport, LEGACY_STORAGE_PREFIX } from "./auth-transport-context";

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
  document.cookie = "spanopticon_transport=api_key; path=/";
  document.cookie = `${LEGACY_STORAGE_PREFIX}_transport=api_key; path=/`;
  sessionStorage.setItem(`${LEGACY_STORAGE_PREFIX}.api_key_plaintext`, "old-secret");
  sessionStorage.setItem(`${LEGACY_STORAGE_PREFIX}.m2m_access_token`, "old-token");
  const writes = vi.spyOn(document, "cookie", "set");
  render(<AuthTransportProvider><ChangeModes /></AuthTransportProvider>);
  expect(document.cookie).not.toContain("spanopticon_transport");
  expect(writes).toHaveBeenCalledTimes(2);
  expect(writes).toHaveBeenCalledWith("spanopticon_transport=; path=/; max-age=0; SameSite=Lax");
  fireEvent.click(screen.getByRole("button", { name: "oidc" }));
  expect(writes).toHaveBeenCalledTimes(2);
  expect(document.cookie).not.toContain(`${LEGACY_STORAGE_PREFIX}_transport`);
  expect(sessionStorage.getItem(`${LEGACY_STORAGE_PREFIX}.api_key_plaintext`)).toBeNull();
  expect(sessionStorage.getItem(`${LEGACY_STORAGE_PREFIX}.m2m_access_token`)).toBeNull();
  expect(sessionStorage.getItem("spanopticon.auth_mode")).toBe("oidc");
  expect(sessionStorage.getItem("spanopticon.api_key_plaintext")).toBeNull();
  expect(sessionStorage.getItem("spanopticon.m2m_access_token")).toBeNull();
});
