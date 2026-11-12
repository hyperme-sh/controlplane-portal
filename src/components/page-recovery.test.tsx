import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import ErrorPage from "@/app/error";
import NotFound from "@/app/not-found";

afterEach(cleanup);

it("offers keyboard recovery for a missing bookmark without repeating its path", async () => {
  render(<NotFound />);
  expect(screen.getByRole("heading", { name: "Page unavailable" })).toBeInTheDocument();
  const user = userEvent.setup();
  await user.tab();
  const link = screen.getByRole("link", { name: "Return to overview" });
  expect(link).toHaveFocus();
  expect(link).toHaveAttribute("href", "/dashboard");
});

it("retries from the keyboard without showing exception details or private names", async () => {
  const reset = vi.fn();
  render(<ErrorPage error={new Error("Private tenant and contract name")} reset={reset} />);
  expect(screen.queryByText(/Private tenant/)).not.toBeInTheDocument();
  const user = userEvent.setup();
  await user.tab();
  expect(screen.getByRole("button", { name: "Try again" })).toHaveFocus();
  await user.keyboard("{Enter}");
  expect(reset).toHaveBeenCalledOnce();
  await user.tab();
  expect(screen.getByRole("link", { name: "Return to overview" })).toHaveFocus();
});
