"use client";

import { SessionProvider } from "next-auth/react";
import { Toaster } from "sonner";

import { EdgeAuthSync } from "@/components/edge-auth-sync";
import { ThemeProvider } from "@/components/theme-provider";
import { QueryProvider } from "@/lib/query-provider";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider refetchInterval={60} refetchOnWindowFocus>
      <AuthTransportProvider>
        <QueryProvider>
          <ThemeProvider>
            <TenantProvider>
              <EdgeAuthSync>
                <Toaster richColors closeButton position="top-right" />
                {children}
              </EdgeAuthSync>
            </TenantProvider>
          </ThemeProvider>
        </QueryProvider>
      </AuthTransportProvider>
    </SessionProvider>
  );
}
