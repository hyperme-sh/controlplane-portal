"use client";

import { SessionProvider } from "next-auth/react";
import { GatewayAuthSync } from "@/components/gateway-auth-sync";
import { ThemeProvider } from "@/components/theme-provider";
import { QueryProvider } from "@/lib/query-provider";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <AuthTransportProvider>
        <QueryProvider>
          <ThemeProvider>
            <TenantProvider>
              <GatewayAuthSync />
              {children}
            </TenantProvider>
          </ThemeProvider>
        </QueryProvider>
      </AuthTransportProvider>
    </SessionProvider>
  );
}
