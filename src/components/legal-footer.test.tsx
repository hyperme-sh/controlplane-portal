import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LegalFooter } from "./legal-footer";
import PrivacyRequestsPage from "@/app/privacy-requests/page";
import appPackage from "../../package.json";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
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
