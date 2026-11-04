import { publicSetting } from "@/lib/public-runtime-config";

/** Keycloak broker aliases declared in infra/keycloak/import/controlplane-realm.json. */
export type SsoBroker = {
  alias: string;
  label: string;
};

export const DEFAULT_SSO_BROKERS: readonly SsoBroker[] = [
  { alias: "microsoft", label: "Microsoft Entra" },
  { alias: "github", label: "GitHub" },
  { alias: "google", label: "Google" },
];

/**
 * Console SSO buttons. Default matches the realm brokers.
 * Set NEXT_PUBLIC_SSO_PROVIDERS to a comma list of aliases, or empty to hide them.
 */
export function ssoBrokersFromEnv(
  raw: string | undefined = publicSetting("NEXT_PUBLIC_SSO_PROVIDERS")
): SsoBroker[] {
  if (raw === "") {
    return [];
  }
  const catalog = new Map(
    DEFAULT_SSO_BROKERS.map((broker) => [broker.alias, broker] as const)
  );
  if (raw === undefined) {
    return [...DEFAULT_SSO_BROKERS];
  }
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((alias) => catalog.get(alias) ?? { alias, label: alias });
}
