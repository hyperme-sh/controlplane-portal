import { execFileSync } from "node:child_process";
import type { NextConfig } from "next";

import { PERMANENT_PORTAL_REDIRECTS } from "./src/lib/site-redirects";

function buildRevision() {
  let value = process.env.GITHUB_SHA || process.env.GIT_SHA || "";
  if (!value) {
    try { value = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
    catch { /* Archives must provide GIT_SHA; absent metadata stays incomplete. */ }
  }
  return /^[a-f0-9]{40}$/.test(value) ? value : "";
}

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_PORTAL_BUILD_REVISION: buildRevision() },
  output: "standalone",
  turbopack: {
    resolveAlias: {
      // This package exposes its CSS through the style export condition.
      "tw-animate-css": "./node_modules/tw-animate-css/dist/tw-animate.css",
    },
  },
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
        { key: "Content-Security-Policy", value: "script-src 'self' 'unsafe-inline' https://connect-js.stripe.com https://js.stripe.com; frame-src https://connect-js.stripe.com https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com; object-src 'none'; base-uri 'self'; frame-ancestors 'self'" },
      ] },
    ];
  },
  async redirects() {
    return [...PERMANENT_PORTAL_REDIRECTS];
  },
};

export default nextConfig;
