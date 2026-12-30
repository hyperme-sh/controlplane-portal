import { readFileSync } from "node:fs";
import { join } from "node:path";

type SecretName = "portal_auth" | "portal_keycloak" | "portal_support" | "portal_device_transfer";
const warned = new Set<SecretName>();

export function portalSecret(name: SecretName, env: Record<string, string | undefined> = process.env): string | undefined {
  if (env.PORTAL_RUNTIME === "worker") {
    const value = env[name]?.replace(/\r?\n$/, "");
    if (value) return value;
    if (name === "portal_auth") throw new Error("Required Portal secret binding is missing or empty: portal_auth");
    return undefined;
  }
  const file = join(/* turbopackIgnore: true */ env.PORTAL_SECRETS_DIR || "/run/secrets", name);
  try {
    const value = readFileSync(/* turbopackIgnore: true */ file, "utf8").replace(/\r?\n$/, "");
    if (value) return value;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new Error(`Cannot read Portal secret file ${file}`);
    }
  }
  if (name === "portal_auth") throw new Error(`Required Portal secret file is missing or empty: ${file}`);
  if (!warned.has(name)) {
    warned.add(name);
    console.warn(`Optional Portal secret file is missing or empty: ${file}`);
  }
  return undefined;
}
