import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  async headers() {
    return [{ source: "/dashboard/hypermesh/host/payouts/:path*", headers: [
      { key: "Cache-Control", value: "no-store" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "Content-Security-Policy", value: "script-src 'self' 'unsafe-inline' https://connect-js.stripe.com https://js.stripe.com; frame-src https://connect-js.stripe.com https://js.stripe.com; object-src 'none'; base-uri 'self'; frame-ancestors 'self'" },
    ] }];
  },
  async redirects() {
    return [
      {
        source: "/dashboard/hypermesh/aiuditor",
        destination: "/dashboard/aiuditor",
        permanent: false,
      },
      {
        source: "/dashboard/hypermesh/aiuditor/:path*",
        destination: "/dashboard/aiuditor/:path*",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
