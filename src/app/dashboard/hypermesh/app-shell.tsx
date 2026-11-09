"use client";

import { publicSetting } from "@/lib/public-runtime-config";
import { useSession } from "next-auth/react";
import type { ReactNode } from "react";

import {
  BrandControls,
  BrandProvider,
  useBrand,
} from "@/app/dashboard/hypermesh/brand-axes";
import { usePortalControls } from "@/hooks/use-portal-controls";


/**
 * Hypermesh page frame inside the console shell: brand styling, the test
 * plane label and connection status. Navigation lives in the console shell.
 */
export function HypermeshAppShell({ children }: { children: ReactNode }) {
  return (
    <BrandProvider>
      <ShellFrame>{children}</ShellFrame>
    </BrandProvider>
  );
}

function ShellFrame({ children }: { children: ReactNode }) {
  const { ground, reader } = useBrand();
  return (
    <div className="hm-instrument" data-ground={ground} data-reader={reader}>
      <ConnectionStatus />
      <div className="hm-frame-row">
        <TestPlaneBanner />
        <details className="hm-appearance">
          <summary>Appearance</summary>
          <BrandControls />
        </details>
      </div>
      <div className="hm-page-content">{children}</div>
    </div>
  );
}

export function TestPlaneBanner() {
  const edge = publicSetting("NEXT_PUBLIC_CPEDGE_URL");
  if (!edge || !/^https:\/\/api\.test\.hyperme\.sh\/?$/.test(edge)) return null;
  return <p className="hm-banner">Test environment</p>;
}

function ConnectionStatus() {
  const { isError } = usePortalControls();
  const { data: session } = useSession();
  if (session?.authError === "RefreshUnavailable") {
    return <p role="status">Sign-in service temporarily unavailable. Reconnecting automatically…</p>;
  }
  if (isError) return <p role="status">Reconnecting your Hypermesh memberships…</p>;
  return null;
}
