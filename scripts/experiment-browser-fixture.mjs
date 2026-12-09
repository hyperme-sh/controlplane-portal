import { constants } from "node:fs";
import { open } from "node:fs/promises";
const fields = (value, names) => value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name));
const text = value => typeof value === "string" && value.length > 0 && value.length <= 2048;
const origin = value => { const url = new URL(value); return url.protocol === "https:" && url.origin === value; };
export function scheduledExperiments(env) {
  return env.GITHUB_ACTIONS === "true" && env.GITHUB_EVENT_NAME === "schedule" &&
    env.GITHUB_WORKFLOW_REF === "FyberLabs/infra/.github/workflows/nightly-integration.yml@refs/heads/main" &&
    env.GITHUB_REPOSITORY === "hyperme-sh/controlplane-portal" && env.GITHUB_REF === "refs/heads/main" && env.NIGHTLY_SUITE === "flags-portal-browser";
}
function validateParticipant(value) {
  try {
    if (!fields(value, ["version", "site_origin", "tenant", "expected_subject", "login"]) || value.version !== 1 ||
        !origin(value.site_origin) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value.tenant) ||
        !text(value.expected_subject) || value.expected_subject.length > 512 || value.expected_subject.startsWith("apikey:") ||
        !fields(value.login, ["url", "origins", "credentials", "steps"]) || new URL(value.login.url).origin !== value.site_origin ||
        !Array.isArray(value.login.origins) || value.login.origins.length < 1 || value.login.origins.length > 4 ||
        !value.login.origins.every(origin) || value.login.origins.includes(value.site_origin) ||
        !value.login.credentials || typeof value.login.credentials !== "object" || Array.isArray(value.login.credentials) ||
        !Object.keys(value.login.credentials).length || Object.keys(value.login.credentials).some(k => !["username", "password", "otp"].includes(k)) ||
        !Object.values(value.login.credentials).every(text) || !Array.isArray(value.login.steps) || !value.login.steps.length || value.login.steps.length > 12) throw Error();
    for (const step of value.login.steps) {
      if (!fields(step, step?.action === "fill" ? ["action", "origin", "selector", "credential"] : ["action", "origin", "selector"]) ||
          !["fill", "click"].includes(step.action) || !value.login.origins.includes(step.origin) || !text(step.selector) || step.selector.length > 256 ||
          step.action === "fill" && !Object.hasOwn(value.login.credentials, step.credential)) throw Error();
    }
    return structuredClone(value);
  } catch { throw Error("Experiment browser fixture unavailable"); }
}
export function validateExperimentBrowserFixture(value) {
  try {
    if (value?.version === 1) return validateParticipant(value);
    if (!fields(value, ["version", "site_origin", "tenant", "expected_subject", "login", "isolation"]) || value.version !== 2 ||
        !fields(value.isolation, ["tenant", "expected_subject", "login"])) throw Error();
    const first = validateParticipant({ version: 1, site_origin: value.site_origin, tenant: value.tenant, expected_subject: value.expected_subject, login: value.login });
    const second = validateParticipant({ version: 1, site_origin: value.site_origin, ...value.isolation });
    if (first.tenant === second.tenant || first.expected_subject === second.expected_subject) throw Error();
    return structuredClone(value);
  } catch { throw Error("Two declared native tenant fixtures required"); }
}
export async function loadExperimentBrowserFixture(path) {
  if (typeof path !== "string" || !path.startsWith("/")) throw Error("Private experiment fixture required");
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.uid !== process.geteuid() || stat.mode & 0o077 || stat.nlink !== 1 || stat.size > 65536) throw Error("Private experiment fixture required");
    const buffer = Buffer.alloc(65537); let size = 0;
    while (size < buffer.length) { const { bytesRead } = await file.read(buffer, size, buffer.length - size, null); if (!bytesRead) break; size += bytesRead; }
    if (!size || size > 65536) throw Error("Private experiment fixture required");
    return validateExperimentBrowserFixture(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, size))));
  } finally { await file.close(); }
}

/** Follow only the canonical native TEST consent page, without preaccepted state.
 * The caller still verifies the returned Portal session and account subject. */
export async function completeExperimentLogin(page, fixture) {
  const returned = url => url.origin === fixture.site_origin &&
    url.pathname.split("/", 2)[1] === "dashboard";
  const consent = url => fixture.login.origins.includes("https://auth.test.hyperme.sh") &&
    url.origin === "https://auth.test.hyperme.sh" &&
    url.pathname === "/realms/controlplane/login-actions/required-action";
  await page.waitForURL(url => returned(url) || consent(url), { timeout: 30000 });
  if (consent(new URL(page.url()))) {
    await page.getByRole("button", { name: "Accept", exact: true }).click();
  }
  await page.waitForURL(returned, { timeout: 30000 });
}
