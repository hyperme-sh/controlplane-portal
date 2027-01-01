// No cookies or credentials. Never follow or print the OIDC response.
const origin = "https://portal.hyperme.sh";
const issuer = "https://auth.hyperme.sh/realms/controlplane";
export const signIn = [["/login"], ["/signup"]];

export function providerRoutes(microsoftHint) {
  return [
    ["/signup?provider=microsoft&callbackUrl=%2Fdashboard%2Fregister", microsoftHint],
    ["/signup?provider=github&callbackUrl=%2Fdashboard%2Fregister", "github"],
    ["/signup?provider=google&callbackUrl=%2Fdashboard%2Fregister", "google"],
  ];
}

export const enrollment = ["/dashboard/hypermesh/enroll?as=renter", "/dashboard/hypermesh/enroll?as=host"];
const routes = [
  ...signIn,
  ["/dashboard"], ["/dashboard/hypermesh"],
  ["/signout/keycloak"], ["/signed-out"],
  ...enrollment.map(path => [path]),
  ...providerRoutes("microsoft-hyperme"),
];

export function matchesSignIn(target, portal, realm, hint) {
  const only = (name, value) => target.searchParams.getAll(name).length === 1
    && target.searchParams.get(name) === value;
  return !target.username && !target.password && !target.hash
    && target.origin + target.pathname === realm + "/protocol/openid-connect/auth"
    && only("client_id", "controlplane-frontend")
    && only("redirect_uri", portal + "/api/auth/callback/keycloak")
    && (hint ? only("kc_idp_hint", hint) : !target.searchParams.has("kc_idp_hint"));
}

export function matchesLogout(target, portal, realm) {
  return !target.username && !target.password && !target.hash
    && target.origin + target.pathname === realm + "/protocol/openid-connect/logout"
    && target.searchParams.size === 2
    && target.searchParams.get("client_id") === "controlplane-frontend"
    && target.searchParams.get("post_logout_redirect_uri") === portal + "/signed-out";
}

export function matchesEnrollment(path, target, portal) {
  return enrollment.includes(path) && !target.username && !target.password && !target.hash
    && target.origin + target.pathname === portal + "/login"
    && target.searchParams.getAll("callbackUrl").length === 1
    && target.searchParams.get("callbackUrl") === path;
}

function matches(path, target, hint) {
  if (enrollment.includes(path)) return matchesEnrollment(path, target, origin);
  if (path === "/signout/keycloak") return matchesLogout(target, origin, issuer);
  if (target.username || target.password || target.hash) return false;
  const endpoint = target.origin + target.pathname;
  if (path === "/dashboard") {
    return target.href === origin + "/dashboard/hypermesh";
  }
  if (path === "/dashboard/hypermesh") {
    return endpoint === origin + "/login"
      && target.searchParams.getAll("callbackUrl").length === 1
      && target.searchParams.get("callbackUrl") === "/dashboard/hypermesh/enroll?as=renter&next=%2Fdashboard%2Fhypermesh";
  }
  return matchesSignIn(target, origin, issuer, hint);
}

export async function checkRedirects(request) {
  const failed = [];
  for (const [path, hint] of routes) {
    try {
      const response = await request(origin + path, {
        redirect: "manual", signal: AbortSignal.timeout(10000),
      });
      if (path === "/signed-out" && response.status === 200) {
        if ((await response.text()).includes('href="/login"')) continue;
        failed.push(path);
        continue;
      }
      await response.body?.cancel();
      const location = response.headers.get("location");
      if (path !== "/signed-out" && [302, 303, 307].includes(response.status)
          && location && matches(path, new URL(location, origin), hint)) {
        continue;
      }
    } catch {
      // Network and URL parsing errors can include request or redirect details.
    }
    failed.push(path);
  }
  if (failed.length) throw new Error("Unexpected Portal redirect or request failure on " + failed.join(", "));
}

if (import.meta.main) {
  try {
    await checkRedirects(fetch);
    console.log("Portal login, signup, enrollment, dashboard and logout checks passed.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
