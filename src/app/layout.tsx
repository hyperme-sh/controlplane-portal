import { PUBLIC_CONFIG_ELEMENT_ID, serializePublicConfig, serverPublicConfig } from "@/lib/public-runtime-config";

import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { LegalFooter } from "@/components/legal-footer";
import { TenantVersionLabel } from "@/components/tenant-version-label";
import { deployedTenantVersions } from "@/lib/deployment-versions";
import { AppProviders } from "@/components/app-providers";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Public browser configuration belongs to each deployment, not the build.
export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  const brand = serverPublicConfig().NEXT_PUBLIC_PORTAL_BRAND || "Hypermesh";
  return { title: { default: brand, template: `%s | ${brand}` }, description: `Customer portal for ${brand}` };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <script id={PUBLIC_CONFIG_ELEMENT_ID} type="application/json"
          dangerouslySetInnerHTML={{ __html: serializePublicConfig() }} />
        <AppProviders>
          {children}
          <LegalFooter tenantVersion={<TenantVersionLabel
            versions={deployedTenantVersions()}
            landingTenantId={serverPublicConfig().NEXT_PUBLIC_LOGIN_TENANT_ID}
          />} />
        </AppProviders>
      </body>
    </html>
  );
}
