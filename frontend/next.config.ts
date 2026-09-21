import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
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
