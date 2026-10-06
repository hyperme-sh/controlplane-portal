"use client";

import type { ReactNode } from "react";

import {
  BrandControls,
  BrandProvider,
  useBrand,
} from "@/app/dashboard/hypermesh/brand-axes";

/** AIuditor page frame inside the console shell. Navigation lives in the console shell. */
export function AiuditorAppShell({ children }: { children: ReactNode }) {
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
      <details className="hm-appearance">
        <summary>Appearance</summary>
        <BrandControls />
      </details>
      {children}
    </div>
  );
}
