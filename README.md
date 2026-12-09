# Control plane portal

Next.js portal with tenant-scoped dashboards and Keycloak sign-in. This
repository contains the frontend, committed API types, an OpenAPI snapshot and
the SDK auth helper needed by its tests; no neighboring checkout is required.

Use Node 24.15.0 (see .node-version) and npm:

    npm ci
    npm run typecheck
    npm test
    npm run dev

Copy .env.example to .env.local and configure the service endpoints and Auth.js
settings for your environment. Keep secrets server-side. The allowlisted browser-visible
NEXT_PUBLIC_* settings are read by the server at runtime and embedded as escaped
JSON in each page. They are public configuration, never a secret store. The same
standalone build can run in test and production without recompiling service URLs.
Set the existing variables in the deployment environment; Docker build arguments
are no longer used for these URLs. AUTH_* remains server-only.

After `npm run build`, run `node scripts/check-runtime-config.mjs` to start the
same standalone artifact twice and verify runtime URLs and secret exclusion in
Chromium. Install Chromium with `npx playwright install chromium` first.

Browser smoke checks use a local identity-provider stub, not live Keycloak:

    npx playwright install chromium
    CI=true AUTH_SECRET=local-test-only-secret-at-least-32-chars AUTH_KEYCLOAK_ID=controlplane-frontend AUTH_KEYCLOAK_ISSUER=http://127.0.0.1:8081/realms/controlplane npm run test:e2e

Production build: set the required auth configuration and run npm run build.
Dockerfile builds a standalone Node 24 image; image publication, deployment,
live login, service integration and payment behavior require separate acceptance.
No deployment workflow or production credential is configured here.

`npm run generate:api-types` regenerates current types from
`contracts/openapi-v1.json` and separate archived compatibility types from
`contracts/legacy-monolith-openapi.json`. The public snapshot projects 301 paths
and 327 schemas from the complete deployed TEST export of all nine configured
owners. `contracts/owner-inputs.json` records the export and public contract
digests, the accepted fixture receipt, and the observed Edge image. Portal's
post-rollout browser and service acceptance is tracked separately under #3.
Owner names stay qualified to prevent schema collisions. The archived monolith
snapshot and `vendor/sdk-auth/keycloakAuth.ts` originate from revision
`2d92d13f38d491c298631b9b9296979c1fbadd19`; archived types do not establish current
service support.

Infra's read-only owner-contract exporter requires normal installed TEST readiness
and refuses partial aggregations. Keep its full export and fixture manifest
private. `node scripts/reconcile-owner-contracts.mjs PRIVATE_EXPORT NEW_PUBLIC_OUTPUT`
projects only edge-declared public owner paths and referenced components. It
refuses missing owners, fetch errors, ambiguous routes and unresolved/external
schema references. Internal paths and unreferenced models are excluded. Legacy
local discriminator targets are resolved only against their exact owner's known
namespace; corrected Edge aggregations already supply those qualified targets.

Scoped consoles use User's persisted `/api/v1/me/profile` identity, not the issuer
subject as a tenant profile ID. Unavailable profiles remain errors and are not
replaced with another account. Lease creation omits `renter_user_id`; Plane derives the current billing identity
from verified authority, independently of a tenant profile or issuer subject.
Directory and payment consumers use the current owner contract. Legacy clients preserve older unscoped deployments separately;
when scoped authority is configured they refuse requests before transport. The
standalone owner contracts do not implement legacy AI inference, Marketplace,
ACL policy/share management, role-directory or registration screens. Those links
are hidden and direct navigation shows availability without mounting the legacy
screen. Current Hypermesh and AIuditor routes remain separate product surfaces.
These source checks do not substitute for final deployment and live acceptance
under #3.

CI checks types, unit tests, browser smoke, production build and the standalone
runtime archive. Main publishes the qualified image to the moving TEST channel;
Infra owns the TEST deployment and verifies the public build asset. The Portal
repository does not configure a production deployment.

Dependency updates pin patched PostCSS and the brace-expansion v1 chain. The
production-only audit is clean at validation time; remaining low/moderate
development-tool findings are tracked in #4. Hosted CI qualification is #2;
owner contracts, image, live authentication and deployment acceptance are #3.
Use PLAYWRIGHT_PORT to select a separate local test-server port when needed.

The canonical portal brand is (s)panopticon. Generated API types and SDK aliases
use spanopticon. Browser storage uses the new namespace; pre-rename credentials
and tenant selection are erased rather than promoted into a new authenticated
session. Users must select their tenant again after the migration.

TEST and production use the same sign-in and sign-up flow. Open `/signup` to
create an account with the configured Keycloak realm. After sign-in, Portal
uses the Auth.js session to open the dashboard and discover the user's tenant
access. Device transfer continues to check the signed-in person and tenant.
The former run-only encrypted-history fixture is unavailable in Portal.

Hypermesh enrollment uses the signed-in Keycloak account. Wallet binding and
the former account device-transfer entry point are retired. Saved device page
links return to the account page.

## Native host owner setup

The request-specific browser handoff, explicit installation review and experimental
Apple silicon approval copy live in this repository. See
[host setup continuation](docs/host-setup-browser-handoff.md). Production build is
already part of the owning portal validation workflow; the transitional
Spanopticon workspace build job is not copied here. These source changes require
compatible auth-service and controlplane-edge contracts before deployment.

CI uses the approved shared-local Linux x64 runner group. Actions qualification
runs the existing unit and contract checks. Successful main CI may publish its
qualified container to the moving TEST channel.

Shared-local runners must have Playwright Chromium system libraries provisioned
before admission to the runner group. CI downloads the pinned browser without
running apt; this avoids package-manager lock contention between runner processes
on the same machine. The browser smoke suite verifies that Chromium can launch.

## Test and stable standalone archives

Successful main validation packages the standalone Node server, static assets and
public files, then tests the extracted archive in Chromium with test and production
runtime settings. The qualified archive is retained as `tested-dist` for 90 days
and published by the pinned shared publisher as `test-<commit>`. Publication has
no deployment credentials and does not execute repository code.

Stable OCI versions use the exact main-qualified runtime at the authorized source
tag. The Portal publisher checks the built routes against its published stable
runtime for a same-major release. See the [owner release policy](docs/release-policy.md).
The standalone archive requires Node 24 and the platform libraries of its Linux
build host.

## Contact verification onboarding

Set `NEXT_PUBLIC_VERIFICATION_ENABLED=true` at build time after configuring the
service and edge route to link registration to `/dashboard/register/verification`.
The default retains the existing enrollment link. This page calls the
edge's authenticated verification routes using both the tenant bearer and original
browser credential. It keeps phone/code state in memory, rejects responses after
a tenant/session change, and does not offer success during outages or review.
The service and edge route must be configured before enabling this journey.
Payout onboarding carries the original credential for the optional payment-service
contact prerequisite; Stripe's existing verification remains separate.
## Test qualification and stable acceptance

GitHub `test-<commit>` prereleases are development snapshots. Their embedded
package version does not reserve a stable version. Portal CI records the tested image and its digest on the qualification run. Owning-package and artifact validation
remain separate from stable release admission. Future test receipts must carry
an explicit non-stable classification.

Stable OCI baselines use the owner's published stable OCI version tags. A development snapshot cannot serve as a stable baseline.

## Coordinated version preparation

Pull requests run the complete portal checks on shared Linux runners with
read-only repository access and local-only authentication fixtures. The lane
checks dependencies, types, unit tests, browser journeys and the actual standalone
archive under both test and production runtime configuration. PR builds use runner-local archives only. It does not tag, publish
a GitHub release, promote an artifact or deploy a portal.

The 0.24 target still needs archive-derived compatibility and exact candidate
binding before changing the owning version. A successful preparation workflow
is consumer evidence, not synchronized release acceptance or live backend proof.

### Actions qualification and stable publication

Main merges and workflow completion do not publish GitHub test releases. Exact
qualification files from main are retained for one day as `tested-dist` for the exact-commit publisher. The pinned
publisher independently verifies a real immutable stable baseline and refuses
qualification snapshots, even if a caller job reports success. Existing valid
stable records are retained; no release, version change, deployment or human
approval prerequisite is introduced by this correction.

US payout address assistance is exposed when payment-service advertises
`payout_location_enabled`. Radar suggestions/standardization fill editable fields;
the payment owner requests fresh Smarty postal-location evidence. Edits, session
changes and expiry clear the displayed observation. Provider keys stay server-side.
This observation does not authorize payouts or establish tax residency. Web phone
verification continues to use OTP (SignalWire by default in verification); Firebase
PNV is a native Android carrier flow, not a browser SMS SDK.

## Host certification administration

The administration overview and dashboard link to live [host certification](docs/host-certification-administration.md) and benchmark review. The host page separates reference approvals, current certificates, queued work and concrete readiness issues; it uses the companion plane inventory API.


## Configured network and organization sessions

For a coordinated scope-aware TEST deployment, set the public runtime flag
`NEXT_PUBLIC_AUTH_SCOPES_REQUIRED=true` with Auth's matching configured generation
and manifest. The same standalone archive can keep the existing flow in other
environments while their owners adopt scoped authority. This public flag contains
no credential and does not itself grant or disable server authorization.

Configured mode discovers only current User `/api/v1/authority/contexts` and the
selected tenant's own `/api/v1/organizations`. After selecting a tenant, a person
must explicitly select their organization, or the separate Network administration
choice offered to a current network admin. Portal exchanges the verified issuer
session at `/auth/scoped-session` or `/auth/network-session` respectively. It does
not create tenants, org memberships or temporary grants to establish access.
Unassociated users may sign in but receive no protected org session. A network
admin needs no org profile; its owner-authorized operator capabilities remain a
separate network session.

Scope choices stay in memory and are bound to the stable authenticated account
and tenant. Normal issuer-token rotation revalidates the same explicit choice;
account/tenant changes clear it. Expired/rejected sessions and owner outages clear
the protected snapshot; the raw issuer token is never substituted for a selected
tenant session. Renewal uses the same explicit scope and current owner checks.
Reload access re-discovers current contexts rather than patching roles or selecting
another org automatically. Generic tenant switching remains unused in this mode.

Adoption depends on the consolidated User #65 authority contract and Auth's network
session support. Native host registration retains its dedicated verified setup
path. This source change does not activate shared TEST, seed fixtures, cut over
services, or complete Auth #3 public acceptance. Use only Infra's configured shared
accounts/scopes after the single reset controller establishes readiness.


The scope selector is available directly on product and operator deep links.
Configured mode does not auto-select a marketplace tenant. Protected query caches
are isolated by account, tenant and org/network selection. Changing authority
unmounts/cancels the old cache instead of rendering its records under a new scope.
Same-scope credential renewal clears protected query data while keeping page
components mounted, preserving unsaved forms and one-time enrollment results. Sign-out can always end the issuer session without acquiring a
new protected scope, including while selection or exchange is pending.

### First-time individual login

When `NEXT_PUBLIC_LOGIN_TENANT_ID` is configured with a valid tenant UUID, the
configured scope flow first discovers current User contexts. An empty successful
result may invoke `POST /api/v1/authority/login-tenant`, then rediscover contexts.
Existing contexts, discovery errors and provisioning refusals do not enroll the
person elsewhere or fabricate access. The POST requires the exact `204` owner
contract and uses the issuer bearer without cookies, redirects or cached results.

The browser sends no tenant, org, role or spending fields. User-service selects
the destination from its own trusted `USER_LOGIN_TENANT_ID`, issuer and client
configuration. Its new individual profile has no implicit organization, billing
or administrator grants. Enable the caller only after the matching owner contract
is installed. Isolated signup tests must not create extra canonical shared TEST
fixtures or change their declared authority.

Discovery follows every organization page before offering an explicit selection.
After enrollment, the session refresh callback rediscovers current contexts/orgs;
it does not manufacture a membership or pick a newly available organization.

The full browser suite runs in Infra’s central `portal-browser` nightly job.
PR and main workflows run unit and contract checks, build the portal, and retain
the scoped standalone-archive and container smoke checks.

## Tenant experiment configuration

Settings links to `/dashboard/settings/experiments`. A selected signed network
session can load policy for s3r.ch, hyperme.sh or the portal through the existing
Edge storage route. Core checks current tenant owner authority on every request;
UI visibility is not authorization. Missing or unavailable service support remains
an error, never a local configuration fallback.

The editor validates variant weights, unique names, conversion names and bounded
safety limits. New experiments start disabled. Explicit saves use the loaded
sequence as a conditional update; conflicts require a reload. Changing tenant,
session or application cancels requests and clears the previous policy. Responses
and configuration are not persisted in browser storage. Signing, delivery and the
trusted metrics worker remain tracked by controlplane-core #49; saving does not
activate a variant or change a release channel.

### Organization accounting

The quota view uses the currently selected organization and a fresh User billing
context on every server read. Configure `PORTAL_ACCOUNTING_ENABLED=true`,
`PORTAL_ACCOUNTING_URL` (HTTPS owner accounting origin), and
`PORTAL_ACCOUNTING_TOKEN` (server credential). The token stays on the server.
`NEXT_PUBLIC_USER_SERVICE_URL` must identify the HTTPS User authority. Missing or
invalid configuration refuses reads; actor balances are never substituted for
organization quotas. Amounts remain exact signed-64-bit decimal strings in the
Portal response, with milliseconds displayed as hours plus any remainder.

The optional `PORTAL_HOSTED_ACCOUNTING_MODULE_URL` is a deployment-owned HTTPS
link. It appears only when the selected backend advertises checkout. The Portal
reads the module URL from deployment configuration. The serving owner validates
the scoped credential and current membership on every action.

Host payout setup is available at **Host → Payouts** when the Payment owner
enables it for the active host. Hosts complete bank setup in Stripe, then check
payout readiness in Portal. The readiness summary uses the Payment owner's
`payout_controls_ready` field for current owner and bank checks. Hosts can still
accept the weekly payout terms and skip a payout. Buyer Checkout and hosted
settlement continue through the advertised accounting module.

Organization consumers require billing #35, payment #76, AI #33, marketplace
#32 and Plane #114. Marketplace access-unit HTTP support additionally requires
events #46 and payment #79. Historical actor allocations keep their original
owner binding. Browser registration is tracked in Infra #922; no local browser
run establishes that registration.

## Visor bots

`/dashboard/hypermesh/bots` provides owner-scoped enrollment, online/platform/
capability status, one-hour session assignment, remote queue control, task
cancellation and credential revocation. It uses the existing authenticated
Hypermesh request helper and requires a current tenant session. A bot credential
is shown once after enrollment and kept only in component memory; changing the
owner session discards it. Local desktop consent remains separate. The service
contract is provided by hypermesh-plane #112; bot agent forwarding is handled by
controlplane-edge #59. No browser opens a local Visor socket.

## Public preparation

[The preparation inventory](docs/public-preparation.md) records the source and
container boundaries, dependency visibility, retained attribution and unresolved
owner legal decisions. Preparation does not authorize public publication.

## Reusable SEA pairing UI

The independent [sea-device-link-ui package](packages/sea-device-link-ui/README.md)
exports accessible sender/receiver flows against the shared SDK and injected owner
adapters. It does not add portal routes; consumer integration is tracked in #131.

## Portal Help

`/dashboard/help` lists private cases for the selected workspace and lets a
customer open, reply to, or reopen their own case. A current network admin for
that workspace can use the operator queue to claim, reply to, and resolve
cases. Requests recheck User authority before calling the case owner. Feature
requests and bug reports continue through the separate moderated feedback page.

Set server-side `SUPPORT_API_URL` to the HTTPS case API origin and
`SUPPORT_API_TOKEN` to the Portal-specific bearer. Configure `AUTH_URL` with the
browser-facing HTTPS Portal origin and the existing User authority at its
trusted HTTPS origin. Issue #244 consumes the case API from FyberLabs/infra
#3545. Cases stay with that owner, including threading and delivery status.
Portal forwards the native sign-in address only when the customer asks for
email updates and User verifies a token with a matching subject and verified
address. Credentials and provider error bodies stay on the server.

## Container image selection

Container builds and CI select images by version or channel tag. CI checks
Dockerfiles, Compose files, and workflow image declarations for digest selectors.
A resolved digest may be recorded as provenance.

Public recovery notices live at `/recovery/{network}`. For example, open
`/recovery/hyperme.sh` to see its signed records and the 72-hour deadline.
A current admin can sign in on the notice page to cancel during the wait.
