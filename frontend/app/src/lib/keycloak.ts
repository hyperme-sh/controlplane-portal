import Keycloak from "keycloak-js";

const url = import.meta.env.VITE_KEYCLOAK_URL;
const realm = import.meta.env.VITE_KEYCLOAK_REALM;
const clientId = import.meta.env.VITE_KEYCLOAK_CLIENT_ID;

export const keycloak =
  url && realm && clientId
    ? new Keycloak({ url, realm, clientId })
    : null;

export function isKeycloakConfigured(): boolean {
  return keycloak !== null;
}
