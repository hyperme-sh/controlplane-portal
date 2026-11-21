import type { ReactNode } from "react";
import Link from "next/link";
import { publicSetting } from "@/lib/public-runtime-config";

export function PortalPublicFrame({ children }: { children: ReactNode }) {
  const brand = publicSetting("NEXT_PUBLIC_PORTAL_BRAND") || "Hyperme.sh";
  return (
    <div className="portal-exit">
      <header className="flex flex-wrap items-baseline justify-between gap-4">
        <Link href="/" className="portal-wordmark">{brand}</Link>
        <span>Spanopticon</span>
      </header>
      <main>{children}</main>
      <footer>
        <a href="https://fyberlabs.com">Fyber Labs</a>
        <a href="mailto:contact@fyberlabs.com">Contact</a>
      </footer>
    </div>
  );
}
