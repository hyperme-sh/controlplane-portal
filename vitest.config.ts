import react from "@vitejs/plugin-react";
import path from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    // Auth.js uses Next extensionless imports that need Vite resolution in Node contracts.
    server: { deps: { inline: ["next-auth"] } },
    environment: "jsdom",
    // Node 26 exposes unavailable localStorage without a file. Let jsdom own storage.
    execArgv: ["--no-experimental-webstorage"],
    env: {
      NEXT_PUBLIC_CPEDGE_URL: "http://127.0.0.1:8000",
      NEXT_PUBLIC_USER_SERVICE_URL: "http://127.0.0.1:8002",
      NEXT_PUBLIC_PAYMENT_SERVICE_URL: "http://127.0.0.1:8003",
      NEXT_PUBLIC_ACL_SERVICE_URL: "http://127.0.0.1:8004",
      NEXT_PUBLIC_MARKETPLACE_SERVICE_URL: "http://127.0.0.1:8005",
      NEXT_PUBLIC_AI_SERVICE_URL: "http://127.0.0.1:8006",
      NEXT_PUBLIC_API_KEYS_SERVICE_URL: "http://127.0.0.1:8007",
    },
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test/setup.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@spanopticon/sdk-auth": path.resolve(__dirname, "./vendor/sdk-auth"),
    },
  },
});
