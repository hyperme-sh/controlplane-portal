import "@testing-library/jest-dom/vitest";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import { setupServer } from "msw/node";

import { setGatewayAuthSnapshot } from "@/lib/gateway-openapi";

import { handlers } from "./msw-handlers";

export const server = setupServer(...handlers);

beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
});

afterEach(() => {
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  setGatewayAuthSnapshot({
    mode: "oidc",
    accessToken: "test-access-token",
    apiKey: null,
    tenantId: "00000000-0000-0000-0000-000000000001",
    tokenKind: "tenant_session",
  });
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(
      "panopticon.current_tenant_id",
      "00000000-0000-0000-0000-000000000001"
    );
  }
});
