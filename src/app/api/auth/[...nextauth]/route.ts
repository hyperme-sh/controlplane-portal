import { handlers } from "@/auth";

/** Auth.js catch-all. Keycloak provider callback is /api/auth/callback/keycloak. */
export const dynamic = "force-dynamic";
export const { GET, POST } = handlers;
