import { render, screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TenantProvider, useTenant, TENANT_STORAGE_KEY } from "./tenant-context";

function Consumer() {
  const { tenantId, setTenantId } = useTenant();
  return (
    <div>
      <span data-testid="tid">{tenantId ?? ""}</span>
      <button type="button" onClick={() => setTenantId("00000000-0000-0000-0000-000000000099")}>
        set
      </button>
    </div>
  );
}

describe("TenantProvider", () => {
  it("persists tenant to localStorage", async () => {
    localStorage.clear();
    render(
      <TenantProvider>
        <Consumer />
      </TenantProvider>
    );
    await userEvent.click(screen.getByRole("button", { name: "set" }));
    expect(localStorage.getItem(TENANT_STORAGE_KEY)).toBe(
      "00000000-0000-0000-0000-000000000099"
    );
  });
});

function Selected() { return <p>{useTenant().tenantId ?? "none"}</p>; }
afterEach(() => { cleanup(); localStorage.clear(); });
it.each(["tenant-a", "tenant-b", "bad-id"])("discards stored placeholder %s", async id => {
  localStorage.setItem(TENANT_STORAGE_KEY, id);
  render(<TenantProvider><Selected /></TenantProvider>);
  await waitFor(() => expect(localStorage.getItem(TENANT_STORAGE_KEY)).toBeNull());
  expect(screen.getByText("none")).toBeInTheDocument();
});
it("preserves a real selected tenant", () => {
  const id = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  localStorage.setItem(TENANT_STORAGE_KEY, id);
  render(<TenantProvider><Selected /></TenantProvider>);
  expect(screen.getByText(id)).toBeInTheDocument();
});

it("opens a fresh session in the deployment login tenant", () => {
  const id = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  vi.stubEnv("NEXT_PUBLIC_LOGIN_TENANT_ID", id);
  try {
    render(<TenantProvider><Selected /></TenantProvider>);
    expect(screen.getByText(id)).toBeInTheDocument();
  } finally {
    vi.unstubAllEnvs();
  }
});
