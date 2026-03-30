/** Background worker: tenant sync only. Token refresh is handled by Keycloak (keycloak-js). */
self.addEventListener(
  "message",
  (event: MessageEvent<{ tenantId: string | null }>) => {
    if (event.data && "tenantId" in event.data) {
      void event.data.tenantId;
    }
  }
);
