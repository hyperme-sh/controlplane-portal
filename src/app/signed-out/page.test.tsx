import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import SignedOutPage from "./page";

afterEach(cleanup);

it("shows local logout completion and an optional provider logout retry during an outage", async () => {
  render(await SignedOutPage({ searchParams: Promise.resolve({ provider: "unavailable" }) }));
  expect(screen.getByRole("heading", { name: "You’re signed out" })).toBeInTheDocument();
  expect(screen.getByText(/identity-provider session may still be active/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Try ending that session" })).toHaveAttribute("href", "/signout/keycloak");
  expect(screen.getByRole("link", { name: "Sign in with another account" })).toHaveAttribute("href", "/login");
});

it("preserves the normal signed-out page after provider logout", async () => {
  render(await SignedOutPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByRole("heading", { name: "You’re signed out" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Hyperme.sh" })).toHaveAttribute("href", "/");
  expect(screen.getByText("Spanopticon")).toBeInTheDocument();
  expect(screen.queryByText(/identity-provider session may still be active/)).not.toBeInTheDocument();
});
