// No cookies or credentials. Never follow or print the OIDC response.
const origin = "https://portal.hyperme.sh";
const authorization = "https://auth.hyperme.sh/realms/controlplane/protocol/openid-connect/auth";

const enrollment = ["/dashboard/hypermesh/enroll?as=renter", "/dashboard/hypermesh/enroll?as=host"];
const routes = [
  ["/login"], ["/signup"], ["/dashboard"], ["/dashboard/hypermesh"],
  ...enrollment.map(path => [path]),
  ["/signup?provider=microsoft&callbackUrl=%2Fdashboard%2Fregister", "microsoft-hyperme"],
  ["/signup?provider=github&callbackUrl=%2Fdashboard%2Fregister", "github"],
  ["/signup?provider=google&callbackUrl=%2Fdashboard%2Fregister", "google"],
];

function matches(path, target, hint) {
  if (target.username || target.password || target.hash) return false;
  const endpoint = target.origin + target.pathname;
  const only = (name, value) => target.searchParams.getAll(name).length === 1
    && target.searchParams.get(name) === value;
  if (path === "/dashboard") {
    return target.href === origin + "/dashboard/hypermesh";
  }
  if (enrollment.includes(path)) {
    return endpoint === origin + "/login" && only("callbackUrl", path);
  }
  if (path === "/dashboard/hypermesh") {
    return endpoint === origin + "/login"
      && only("callbackUrl", "/dashboard/hypermesh/enroll?as=renter&next=%2Fdashboard%2Fhypermesh");
  }
  return endpoint === authorization && only("client_id", "controlplane-frontend")
    && only("redirect_uri", origin + "/api/auth/callback/keycloak")
    && (hint ? only("kc_idp_hint", hint) : !target.searchParams.has("kc_idp_hint"));
}

export async function checkRedirects(request) {
  const failed = [];
  for (const [path, hint] of routes) {
    try {
      const response = await request(origin + path, {
        redirect: "manual", signal: AbortSignal.timeout(10000),
      });
      await response.body?.cancel();
      const location = response.headers.get("location");
      if ([302, 303, 307].includes(response.status) && location && matches(path, new URL(location, origin), hint)) {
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
    console.log("Portal login, signup, enrollment and dashboard redirects passed.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
