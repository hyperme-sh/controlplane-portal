import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LegalFooter } from "./legal-footer";
import { TenantVersionLabel } from "./tenant-version-label";
import { TenantProvider, useTenant } from "@/lib/tenant-context";
import { deployedTenantVersions } from "@/lib/deployment-versions";
import PrivacyRequestsPage from "@/app/privacy-requests/page";
import appPackage from "../../package.json";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  window.localStorage.clear();
});

it("identifies the built Portal release in the footer", () => {
  const revision = "0123456789abcdef0123456789abcdef01234567";
  vi.stubEnv("NEXT_PUBLIC_PORTAL_BUILD_REVISION", revision);
  render(<LegalFooter />);
  expect(screen.getByText(`Version ${appPackage.version} · Build ${revision.slice(0, 12)}`)).toBeTruthy();
});

it("shows the Portal version when the compiled revision is unavailable", () => {
  vi.stubEnv("NEXT_PUBLIC_PORTAL_BUILD_REVISION", undefined);
  render(<LegalFooter />);
  expect(screen.getByText(`Version ${appPackage.version}`)).toBeTruthy();
});

it("keeps the deployed bundle tag fixed while the selected tenant changes", () => {
  const first = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const second = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
  const unversioned = "cccccccc-cccc-cccc-cccc-cccccccccccc";
  vi.stubEnv("NEXT_PUBLIC_LOGIN_TENANT_ID", first);
  vi.stubEnv("SPANOPTICON_BUNDLE_TAG", "0.24.0-test.73");
  vi.stubEnv("PORTAL_TENANT_VERSIONS", JSON.stringify({
    [first]: "1.2.3",
    [second]: "4.5.6",
    [unversioned]: "test",
  }));
  function SelectTenant() {
    const { setTenantId } = useTenant();
    return <>
      <button onClick={() => setTenantId(second)}>Select second</button>
      <button onClick={() => setTenantId(unversioned)}>Select unversioned</button>
    </>;
  }

  render(<TenantProvider>
    <SelectTenant />
    <LegalFooter tenantVersion={<TenantVersionLabel versions={deployedTenantVersions()} landingTenantId={first} />} />
  </TenantProvider>);
  expect(screen.getByText("Tenant version 1.2.3")).toBeTruthy();
  expect(screen.getByText("Spanopticon bundle 0.24.0-test.73")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Select second" }));
  expect(screen.getByText("Tenant version 4.5.6")).toBeTruthy();
  expect(screen.queryByText("Tenant version 1.2.3")).toBeNull();
  expect(screen.getByText("Spanopticon bundle 0.24.0-test.73")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Select unversioned" }));
  expect(screen.queryByText(/^Tenant version /)).toBeNull();
});

it("reports an individual Portal deployment without a bundle tag", () => {
  vi.stubEnv("SPANOPTICON_BUNDLE_TAG", "test");
  render(<LegalFooter />);
  expect(screen.getByText("Spanopticon bundle Not deployed")).toBeTruthy();
});

describe("public privacy navigation", () => {
  it("offers canonical policies and requests without a session provider", () => {
    render(<LegalFooter />);
    expect(screen.getByRole("navigation", { name: "Legal" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Privacy" }).getAttribute("href")).toBe("https://hyperme.sh/privacy");
    expect(screen.getByRole("link", { name: "Terms" }).getAttribute("href")).toBe("https://hyperme.sh/terms");
    expect(screen.getByRole("link", { name: "Privacy requests" }).getAttribute("href")).toBe("/privacy-requests");
    expect(screen.getByText(/18 and older/)).toBeTruthy();
  });
  it("provides email and postal requests publicly without sending account data", () => {
    const { container } = render(<PrivacyRequestsPage />);
    expect(screen.getByRole("link", { name: "legal@hyperme.sh" }).getAttribute("href")).toBe("mailto:legal@hyperme.sh");
    expect(container.querySelector("address")?.textContent).toContain("116 Agnes Rd, Ste 200");
    expect(container.querySelector("address")?.textContent).toContain("Knoxville, TN 37919");
    expect(screen.getByText(/California requests.*within 10 business days/)).toBeTruthy();
    expect(screen.getByText(/We respond within 45 days/)).toBeTruthy();
    expect(screen.getByText(/Virginia appeals within 60 days and explain the outcome in writing/)).toBeTruthy();
    expect(screen.getByText(/Do not send passwords/)).toBeTruthy();
    expect(container.querySelector("form")).toBeNull();
  });
});
