"use client";

import { SessionProvider } from "next-auth/react";
import { BrowserCrashProvider } from "@/components/browser-crash-consent";
import { CrashReporting } from "@/components/crash-reporting";
import { Toaster } from "sonner";

import { AccountClosureLogout } from "@/components/account-closure-logout";
import { SessionRecovery } from "@/components/session-recovery";
import { EdgeAuthSync } from "@/components/edge-auth-sync";
import { ThemeProvider } from "@/components/theme-provider";
import { QueryProvider } from "@/lib/query-provider";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider refetchInterval={60} refetchOnWindowFocus>
      <CrashReporting />
      <AuthTransportProvider>
        <QueryProvider>
          <ThemeProvider>
            <TenantProvider>
              <BrowserCrashProvider>
              <AccountClosureLogout>
              <EdgeAuthSync>
                <SessionRecovery>
                  <Toaster richColors closeButton position="top-right" />
                  {children}
                </SessionRecovery>
              </EdgeAuthSync>
              </AccountClosureLogout>
              </BrowserCrashProvider>
            </TenantProvider>
          </ThemeProvider>
        </QueryProvider>
      </AuthTransportProvider>
    </SessionProvider>
  );
}
