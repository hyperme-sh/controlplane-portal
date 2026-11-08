"use client";
import { TenantSwitcher } from "@/components/tenant-switcher";
import { publicSetting } from "@/lib/public-runtime-config";
export default function OperatorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") === "true" && <TenantSwitcher />}{children}</>;
}
