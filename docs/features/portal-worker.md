# Portal Worker build

The production target is the OpenNext Worker `hypermesh-portal`. TEST continues
to use the Node standalone container. The Worker build workflow installs the
locked tools, runs the configuration contract and builds with
`npm run check:worker`. Wrangler reports upload and compressed sizes in its
dry run. Pull requests also stage the bundle outside the checkout for a
second dry run without deployment credentials.

On main or manual CI dispatch, a disposable local Worker checks health, both
generic sign-in redirects, the runtime public URL and the signed-out dashboard guard.
Generic login and signup must omit provider hints. Provider signup must select
`microsoft`, `github` or `google` on the disposable issuer. Only the production
check expects `microsoft-hyperme`.
Both direct enrollment links must return to login on the preview origin with
the selected role preserved in a single callback. The preview generates its own
temporary signing value and never follows the redirect. Local preview startup
time includes tooling overhead. Only a real upload can report platform startup
CPU time and enforce the target account's plan limits.

## Deployment inputs

Keep `PORTAL_RUNTIME=worker` when merging the public runtime settings from
[Infra](https://github.com/FyberLabs/infra/issues/5606) into Wrangler vars.
Portal reads the public settings at request time. Never put signing credentials
in those vars, build inputs or assets. Pass the required `portal_auth` secret
binding through the deployment's private secrets file. Optional bindings use
the same names as the container files, `portal_keycloak`, `portal_support`
and `portal_device_transfer`. The public PKCE client needs no client secret.
Keep experiment identity disabled without a file-based key provider.

The [deployment workflow](../../.github/workflows/deploy-production-workers.yml)
owns publishing. Infrastructure owns DNS and routing. See the
[web delivery design](https://github.com/hyperme-sh/docs/blob/main/design/v0-plus-design-paper.md#d11-runtime-ownership-and-web-delivery).

## Signed-out production checks

After the selected revision serves health, a separate deployment CI job
checks login, signup, dashboard, enrollment and logout paths without credentials. Login and
signup must redirect to the production controlplane realm with the Portal
client and callback. Generic login and signup must omit `kc_idp_hint`.
The job also requests each registration link with its return path. It
expects exactly one hint matching `microsoft-hyperme`, `github` or `google`.
This checks Portal routing only. It cannot confirm provider activation or
account continuity. A rollback to a tag that uses the shared Microsoft
alias will also report the mismatch after publication.

The `/dashboard` alias must redirect to
`/dashboard/hypermesh`. A separate request to that path must redirect to
login with the renter enrollment callback and the original dashboard as
the destination after enrollment. Direct requests to
`/dashboard/hypermesh/enroll?as=renter` and `/dashboard/hypermesh/enroll?as=host`
must each redirect to login with the original path and role as the sole
`callbackUrl`. The job stops before Keycloak and
reports failing paths without logging redirect URLs or cookies.

The signed-out request to `/signout/keycloak` must point to the production
realm logout endpoint with only the Portal client ID and the fixed
`https://portal.hyperme.sh/signed-out` return URL. A separate request to
`/signed-out` must return HTTP 200 with a link to `/login`. Neither request
uses a session or verifies termination of a signed-in session.

A failed check marks the workflow failed after publication. It leaves the
serving revision in place. See [production rollback](../releasing.md#production-worker).
These checks do not establish authenticated session continuity or payment
return behavior.

## Microsoft signup

The registration page uses `/signup?provider=microsoft`. When the Worker
has `AUTH_URL=https://portal.hyperme.sh` and
`AUTH_KEYCLOAK_ISSUER=https://auth.hyperme.sh/realms/controlplane`, the
server requests the dedicated Keycloak alias `microsoft-hyperme`.
Coordinate the production release with the issuer owner so the dedicated
registration is active and existing account links are preserved.
TEST retains `microsoft`. Google, GitHub and unhinted login are unchanged.

## Returning sessions

Keep the same private `portal_auth` binding across normal releases and
rollbacks. Auth.js reads the issuer, client ID and credentials together
for each request. Sign-in and access-token renewal use that same configuration.
Synthetic tests cover refresh and a fresh module loading a session from
the sign-in callback through the Auth.js codec with the same binding.
On main and manual Worker builds, CI builds the first parent separately
with its own lockfile. The parent Auth.js codec creates a synthetic session
using a temporary binding shared by the two disposable Workers. CI checks
each health revision before requesting the session, first on the parent
and then on the current build. Both must return the same account and
access token and omit refresh and ID tokens. No Keycloak request is needed.
On the current build, the same returning account opens the marketing site's
renter signup, host enrollment and renter catalog links. The preview checks
the exact signup redirect, then requests the expected enrollment page on
the disposable origin and checks its title. It never follows a returned URL.
This checks consecutive source revisions. Browser continuity across
deployed versions remains open.
