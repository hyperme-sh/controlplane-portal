import type { NextConfig } from "next";

import { PERMANENT_PORTAL_REDIRECTS } from "./src/lib/site-redirects";

const nextConfig: NextConfig = {
  output: "standalone",
  async headers() {
    return [
      { source: "/:path*", headers: [
        { key: "Permissions-Policy", value: "local-network-access=(), loopback-network=(), local-network=()" },
      ] },
      { source: "/api/auth/:path*", headers: [
        { key: "Cache-Control", value: "private, no-store, max-age=0" },
      ] },
      { source: "/dashboard/hypermesh/host/payouts/:path*", headers: [
        { key: "Cache-Control", value: "no-store" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Content-Security-Policy", value: "script-src 'self' 'unsafe-inline' https://connect-js.stripe.com https://js.stripe.com; frame-src https://connect-js.stripe.com https://js.stripe.com; object-src 'none'; base-uri 'self'; frame-ancestors 'self'" },
      ] },
    ];
  },
  async redirects() {
    return [...PERMANENT_PORTAL_REDIRECTS];
  },
};

export default nextConfig;
