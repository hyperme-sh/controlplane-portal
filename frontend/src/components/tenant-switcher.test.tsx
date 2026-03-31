import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TenantSwitcher } from "./tenant-switcher";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";

describe("TenantSwitcher", () => {
  it("invalidates TanStack Query cache when tenant changes", async () => {
    localStorage.clear();
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const spy = vi.spyOn(queryClient, "invalidateQueries");

    render(
      <QueryClientProvider client={queryClient}>
        <AuthTransportProvider>
          <TenantProvider>
            <TenantSwitcher />
          </TenantProvider>
        </AuthTransportProvider>
      </QueryClientProvider>
    );

    await userEvent.click(screen.getByRole("combobox"));
    await userEvent.click(
      await screen.findByRole("option", { name: /Demo tenant A/i })
    );
    expect(spy).toHaveBeenCalled();
  });
});
