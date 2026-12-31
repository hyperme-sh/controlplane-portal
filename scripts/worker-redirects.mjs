// No cookies or credentials. Never follow or print the OIDC response.
const origin = "https://portal.hyperme.sh";
const authorization = "https://auth.hyperme.sh/realms/controlplane/protocol/openid-connect/auth";

function matches(path, target) {
  if (target.username || target.password || target.hash) return false;
  const endpoint = target.origin + target.pathname;
  const only = (name, value) => target.searchParams.getAll(name).length === 1
    && target.searchParams.get(name) === value;
  if (path === "/dashboard") {
    return target.href === origin + "/dashboard/hypermesh";
  }
  if (path === "/dashboard/hypermesh") {
    return endpoint === origin + "/login"
      && only("callbackUrl", "/dashboard/hypermesh/enroll?as=renter&next=%2Fdashboard%2Fhypermesh");
  }
  return endpoint === authorization && only("client_id", "controlplane-frontend")
    && only("redirect_uri", origin + "/api/auth/callback/keycloak");
}

export async function checkRedirects(request) {
  const failed = [];
  for (const path of ["/login", "/signup", "/dashboard", "/dashboard/hypermesh"]) {
    try {
      const response = await request(origin + path, {
        redirect: "manual", signal: AbortSignal.timeout(10000),
      });
      await response.body?.cancel();
      const location = response.headers.get("location");
      if ([302, 303, 307].includes(response.status) && location && matches(path, new URL(location, origin))) {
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
    console.log("Portal login, signup and dashboard redirects passed.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
