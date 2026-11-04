"use client";

import { useSession } from "next-auth/react";
import type { ReactNode } from "react";

import {
  BrandControls,
  BrandProvider,
  useBrand,
} from "@/app/dashboard/hypermesh/brand-axes";
import { stackedGrantLabels } from "@/app/dashboard/hypermesh/role";
import { usePortalControls } from "@/hooks/use-portal-controls";

const TEST_PLANE_COPY =
  "Test plane — card charges use test keys until live lease is enabled.";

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
      <TestPlaneBanner />
      <ConnectionStatus />
      <div className="hm-frame-row">
        <GrantLabels />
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
  return (
    <p className="hm-banner" role="status">
      {TEST_PLANE_COPY}
    </p>
  );
}

function GrantLabels() {
  const { data: controls } = usePortalControls();
  return (
    <p className="hm-role-nav" aria-label="Hypermesh grants">
      {stackedGrantLabels(controls).map((label) => (
        <span key={label} className="hm-role-on">
          {label}
        </span>
      ))}
    </p>
  );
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
