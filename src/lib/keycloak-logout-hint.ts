import { portalSecret } from "./portal-secret";
import { cookies } from "next/headers";
import { decode, encode } from "next-auth/jwt";

const cookieName = "portal-keycloak-logout";
const path = "/signout/keycloak";
const maxAge = 60;

function cookieOptions(age: number) {
  return {
    path,
    maxAge: age,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
  };
}

export async function rememberKeycloakLogoutHint(idToken: unknown) {
  const secret = portalSecret("portal_auth");
  if (!secret || typeof idToken !== "string" || !idToken) return;
  const value = await encode({ token: { hint: idToken }, secret, salt: cookieName, maxAge });
  if (value.length > 3800) return;
  (await cookies()).set(cookieName, value, cookieOptions(maxAge));
}

export async function consumeKeycloakLogoutHint(): Promise<string | undefined> {
  const jar = await cookies();
  const saved = jar.get(cookieName);
  if (!saved) return;
  jar.set(cookieName, "", cookieOptions(0));
  const secret = portalSecret("portal_auth");
  if (!secret) return;
  const token = await decode({ token: saved.value, secret, salt: cookieName }).catch(() => null);
  return typeof token?.hint === "string" ? token.hint : undefined;
}
