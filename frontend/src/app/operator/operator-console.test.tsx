import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OperatorConsole } from "@/app/operator/operator-console";

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode;
    href: string;
  }) => <a href={href}>{children}</a>,
}));

const supportClaims = ["operator:console", "operator:support"];

afterEach(() => {
  cleanup();
});

describe("operator console", () => {
  it("denies org admin, host manage, and product groups without operator:console", () => {
    render(
      <OperatorConsole tenants={[{id: "tenant-a", name: "Fixture tenant"}]}
        screen="home"
        claims={["host:manage_tenants", "org:own", "org:manage"]}
        roles={["admin"]}
        groups={["host", "renter"]}
      />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("operator:console required");
    expect(screen.queryByLabelText(/email, org/i)).not.toBeInTheDocument();
  });

  it("requires a tenant before search", async () => {
    const user = userEvent.setup();
    render(<OperatorConsole tenants={[{id: "tenant-a", name: "Fixture tenant"}]} screen="home" claims={supportClaims} />);
    expect(screen.getByText(/nothing runs until a tenant is selected/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/email, org/i)).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Tenant"), "tenant-a");
    expect(screen.getByLabelText(/email, org/i)).toBeInTheDocument();
  });

  it("hides support screens when the session has only the console claim", async () => {
    const user = userEvent.setup();
    render(
      <OperatorConsole tenants={[{id: "tenant-a", name: "Fixture tenant"}]} screen="directory" claims={["operator:console"]} />
    );
    await user.selectOptions(screen.getByLabelText("Tenant"), "tenant-a");
    expect(screen.getByRole("alert")).toHaveTextContent("operator:support required");
  });

  it("bans and lifts without a user suspend button", async () => {
    const user = userEvent.setup();
    render(<OperatorConsole tenants={[{id: "tenant-a", name: "Fixture tenant"}]} screen="subject" claims={supportClaims} />);
    await user.selectOptions(screen.getByLabelText("Tenant"), "tenant-a");
    expect(screen.queryByRole("button", { name: /suspend/i })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Reason"), "abuse");
    await user.click(screen.getByRole("button", { name: "Ban" }));
    expect(screen.getByText(/Banned since this case/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("message was not sent");
    await user.clear(screen.getByLabelText("Reason"));
    await user.type(screen.getByLabelText("Reason"), "restored");
    await user.click(screen.getByRole("button", { name: "Lift ban" }));
    expect(screen.getByText("Ban lifted")).toBeInTheDocument();
  });

  it("shows host posture without image or firmware controls", async () => {
    const user = userEvent.setup();
    render(
      <OperatorConsole tenants={[{id: "tenant-a", name: "Fixture tenant"}]}
        screen="plugin"
        pluginId="hypermesh.hosts"
        claims={[...supportClaims, "operator:resolve"]}
      />
    );
    await user.selectOptions(screen.getByLabelText("Tenant"), "tenant-a");
    expect(screen.getByText("Posture only. Image and firmware stay on the box.")).toBeInTheDocument();
    expect(screen.getByText("green")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /update host/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /image/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /firmware/i })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Reason"), "drain");
    await user.click(screen.getByRole("button", { name: "Pause selling" }));
    expect(screen.getByText("pause requested")).toBeInTheDocument();
  });

  it("keeps suite edits off the support claim and leaves Tennessee empty", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <OperatorConsole tenants={[{id: "tenant-a", name: "Fixture tenant"}]}
        screen="plugin"
        pluginId="hypermesh.models"
        claims={supportClaims}
      />
    );
    await user.selectOptions(screen.getByLabelText("Tenant"), "tenant-a");
    expect(screen.getByText(/Support cannot edit the cert suite/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /edit suite/i })).not.toBeInTheDocument();

    rerender(
      <OperatorConsole tenants={[{id: "tenant-a", name: "Fixture tenant"}]}
        screen="plugin"
        pluginId="tennessee-windage"
        claims={supportClaims}
        initialTenantId="tenant-a"
      />
    );
    expect(screen.getByText(/slot stays empty/i)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

it("requires program authority for reference benchmark review", () => {
  render(<OperatorConsole tenants={[{id: "tenant-a", name: "Fixture tenant"}]} screen="benchmarks" claims={["operator:console", "operator:support"]} initialTenantId="tenant-a" />);
  expect(screen.getByRole("alert")).toHaveTextContent("operator:program");
  expect(screen.queryByRole("button", {name:"Approve reference benchmark"})).not.toBeInTheDocument();
});
