import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from "@tailwindcss/vite"
import path from "path"

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "")
  const apiProxyTarget =
    env.VITE_DEV_PROXY_TARGET || "http://127.0.0.1:8000"

  return {
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    // Default Vite port; Keycloak client allows 5173 and 3000 (see controlplane-realm.json).
    port: 5173,
    host: '0.0.0.0',
    proxy: {
      '/api': {
        target: apiProxyTarget,
        changeOrigin: true,
      }

    },
    allowedHosts: ['demo.dev.xyz', 'netflix.demo.dev.xyz', 'fsrapp.netflix.com', 'localhost']
  },
  build: {
    outDir: "../../backend/api/ui",
    emptyOutDir: true,
  },
  }
})
