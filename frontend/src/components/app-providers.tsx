"use client";

import { SessionProvider } from "next-auth/react";
import { QueryProvider } from "@/lib/query-provider";
import { TenantProvider } from "@/lib/tenant-context";
import { ThemeProvider } from "@/components/theme-provider";

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <QueryProvider>
        <ThemeProvider>
          <TenantProvider>{children}</TenantProvider>
        </ThemeProvider>
      </QueryProvider>
    </SessionProvider>
  );
}
