import { PUBLIC_CONFIG_ELEMENT_ID, serializePublicConfig } from "@/lib/public-runtime-config";

import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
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

export const metadata: Metadata = {
  title: "Spanopticon",
  description: "Multi-tenant control plane console",
};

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
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
