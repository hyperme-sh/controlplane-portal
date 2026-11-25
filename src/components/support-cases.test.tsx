import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SupportCases } from "./support-cases";

const scope = vi.hoisted(() => ({
  tenantId: "a0b70e4f-2565-4c83-a72c-c3f46bd0a774",
  accountSubject: "portal-customer",
  accessToken: "initial",
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({ status: "authenticated", data: { accountSubject: scope.accountSubject, accessToken: scope.accessToken } }),
}));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: scope.tenantId }) }));

const supportCase = {
  id: "case-1", subject: "Cannot connect to my rental", status: "open",
  updated_at: "2026-11-25T16:00:00Z", assignee_subject: null, source_reference: null,
  delivery_status: "not_requested", messages: [
    { id: "message-1", actor: "customer", body: "The expected instance is unavailable.", created_at: "2026-11-25T16:00:00Z" },
  ],
};
const requests = (mock: ReturnType<typeof vi.fn<typeof fetch>>) =>
  mock.mock.calls.map(([, options]) => JSON.parse(String(options?.body)));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  scope.tenantId = "a0b70e4f-2565-4c83-a72c-c3f46bd0a774";
  scope.accessToken = "initial";
});

it("preserves an unconfirmed case update and its retry key across credential refresh", async () => {
  const upstream = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ cases: [], next_cursor: null, can_manage: false }))
    .mockResolvedValueOnce(Response.json({ error: "upstream unavailable" }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ case: supportCase }, { status: 201 }));
  vi.stubGlobal("fetch", upstream);
  const { rerender } = render(<SupportCases />);
  fireEvent.click(await screen.findByText("Open a support case"));
  fireEvent.change(screen.getByLabelText("Subject"), { target: { value: supportCase.subject } });
  fireEvent.change(screen.getByLabelText("What can we help with?"), { target: { value: "The expected instance is unavailable." } });
  fireEvent.click(screen.getByRole("button", { name: "Open case" }));
  await screen.findByRole("button", { name: "Retry same update" });
  scope.accessToken = "renewed";
  rerender(<SupportCases />);
  expect(screen.getByLabelText("Subject")).toHaveValue(supportCase.subject);
  fireEvent.click(screen.getByRole("button", { name: "Retry same update" }));
  await screen.findByRole("heading", { name: supportCase.subject });
  const [, original, retry] = requests(upstream);
  expect(retry).toEqual(original);
  expect(retry).toMatchObject({ view: "customer", tenant_id: scope.tenantId, operation: "create", email_updates: false });
  expect(screen.queryByRole("button", { name: "Operator queue" })).not.toBeInTheDocument();
});

it("requires an explicit operator action and shows failed email with the case", async () => {
  const operatorCase = { ...supportCase, source_reference: "email:message-1", delivery_status: "failed" };
  const upstream = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ cases: [], next_cursor: null, can_manage: true }))
    .mockResolvedValueOnce(Response.json({ cases: [operatorCase], next_cursor: null, can_manage: true }))
    .mockResolvedValueOnce(Response.json({ case: operatorCase }))
    .mockResolvedValueOnce(Response.json({ case: { ...operatorCase, assignee_subject: scope.accountSubject } }));
  vi.stubGlobal("fetch", upstream);
  render(<SupportCases />);
  fireEvent.click(await screen.findByRole("button", { name: "Operator queue" }));
  fireEvent.click(await screen.findByRole("button", { name: /Cannot connect to my rental/ }));
  await screen.findByText("Email failed");
  expect(screen.getByText("email:message-1")).toBeInTheDocument();
  expect(upstream).toHaveBeenCalledTimes(3);
  fireEvent.click(screen.getByRole("button", { name: "Assign to me" }));
  expect(await screen.findByText("You")).toBeInTheDocument();
  expect(requests(upstream)[3]).toMatchObject({ operation: "action", view: "operator", action: "assign" });
});

it("drops the case and pending response on workspace change", async () => {
  let finishRead: (value: Response) => void = () => {};
  const upstream = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ cases: [supportCase], next_cursor: null, can_manage: false }))
    .mockImplementationOnce(() => new Promise(resolve => { finishRead = resolve; }))
    .mockResolvedValueOnce(Response.json({ cases: [], next_cursor: null, can_manage: false }));
  vi.stubGlobal("fetch", upstream);
  const { rerender } = render(<SupportCases />);
  fireEvent.click(await screen.findByRole("button", { name: /Cannot connect to my rental/ }));
  scope.tenantId = "3ac4e50f-12b2-486f-916b-41181f7645aa";
  rerender(<SupportCases />);
  await screen.findByText("There are no support cases in this view.");
  finishRead(Response.json({ case: supportCase }));
  await waitFor(() => expect(upstream.mock.calls[1][1]?.signal?.aborted).toBe(true));
  expect(screen.queryByText("The expected instance is unavailable.")).not.toBeInTheDocument();
});

it("loads earlier replies once and preserves the recent messages", async () => {
  const earlier = {
    id: "message-0", actor: "operator", body: "An earlier response", created_at: "2026-11-25T15:00:00Z",
  };
  const upstream = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ cases: [supportCase], next_cursor: null, can_manage: false }))
    .mockResolvedValueOnce(Response.json({ case: { ...supportCase, older_messages_cursor: "message-1" } }))
    .mockResolvedValueOnce(Response.json({ case: {
      ...supportCase, messages: [earlier, ...supportCase.messages], older_messages_cursor: null,
    } }));
  vi.stubGlobal("fetch", upstream);
  render(<SupportCases />);
  fireEvent.click(await screen.findByRole("button", { name: /Cannot connect to my rental/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Load earlier replies" }));
  const first = await screen.findByText(earlier.body);
  const recent = screen.getByText(supportCase.messages[0].body);
  expect(first.compareDocumentPosition(recent) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Load earlier replies" })).not.toBeInTheDocument();
  expect(requests(upstream)[2]).toMatchObject({ operation: "read", id: "case-1", before: "message-1" });
});
