import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CatalogCertificationBadge, HostCertificationBadge } from "./certification-badge";

describe("plane certification badges", () => {
  afterEach(cleanup);

  it.each([
    [true, undefined, "Certified"],
    [false, "soak_pending", "Soak pending"],
    [false, "candidate", "Candidate"],
    [false, undefined, "Candidate"],
    [false, "certified", "Candidate"],
  ] as const)("catalog certified=%s state=%s displays %s", (certified, certification_state, label) => {
    render(<CatalogCertificationBadge entry={{ certified, certification_state }} />);
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.queryByText(/verified run/i)).not.toBeInTheDocument();
  });

  it.each([
    ["green", false, "Green"],
    ["suspended", false, "Red"],
    ["never-run", false, "Never run"],
    ["green", true, "Under override"],
    ["suspended", true, "Under override"],
  ] as const)("host %s held=%s displays %s", (path_b_state, schedule_hold, label) => {
    render(<HostCertificationBadge host={{ path_b_state, schedule_hold }} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("does not infer never-run from an older uncertified response", () => {
    render(<HostCertificationBadge host={{ certified: false }} />);
    expect(screen.getByText("Not certified")).toBeInTheDocument();
    expect(screen.queryByText("Never run")).not.toBeInTheDocument();
  });

  it("updates when the API hold changes", () => {
    const { rerender } = render(<HostCertificationBadge host={{ path_b_state: "green", schedule_hold: false }} />);
    expect(screen.getByText("Green")).toBeInTheDocument();
    rerender(<HostCertificationBadge host={{ path_b_state: "green", schedule_hold: true }} />);
    expect(screen.queryByText("Green")).not.toBeInTheDocument();
    expect(screen.getByText("Under override")).toBeInTheDocument();
  });
});
