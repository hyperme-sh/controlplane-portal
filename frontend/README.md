# Panopticon console (Next.js)

Phase 3 web dashboard: **App Router**, **TanStack Query**, **next-themes**, **NextAuth.js** with Keycloak (PKCE). `/login` sends the browser straight to that sign-in screen, which already offers Entra, GitHub, and Google. Tenant switcher (lists and creates tenants via the control-plane edge `GET`/`POST /api/v1/tenants`), users plus **groups & organizations** (`/dashboard/groups` → user-service `:8002`, current `X-Tenant-ID`), **roles** (`/dashboard/roles` — list via the control-plane edge `/api/v1/roles/`, assign/unassign via user-service), **ACL / SociACL** (`/dashboard/acl` — multi-step who/what/constraints builder, tenant share list, live evaluate allow/deny + reason), and **settings** (`/dashboard/settings` — tenant, auth mode, `/account/me`, `app_configuration`, Keycloak account/MFA links, preferred AI model).

## Setup

```bash
cp .env.example .env.local
# Set AUTH_SECRET (e.g. openssl rand -base64 32)
```

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Dev server (default http://localhost:3000) |
| `npm run build` | Production build (requires `AUTH_SECRET`) |
| `npm run typecheck` | Strict TypeScript checking, including tests and shared auth SDK imports; runs in frontend CI |
| `npm test` | Vitest (tenant switcher, pages, and hooks) |
| `npm run test:e2e` | Playwright smoke (login render + unauthenticated redirect; no Docker) |

Register `http://localhost:3000/api/auth/callback/keycloak` (Auth.js Keycloak provider; catch-all `src/app/api/auth/[...nextauth]/route.ts`) in Keycloak client **Valid redirect URIs** if sign-in fails. Test-plane origin: `https://portal.test.hyperme.sh/api/auth/callback/keycloak` on the same `controlplane-frontend` client.

Image: `frontend/Dockerfile` (port 8080, standalone). CI `.github/workflows/acr-frontend-test.yml` pushes `acrfybercg47.azurecr.io/panopticon-frontend` as `:<sha>` and `:test`, then pins `pano-portal-test` to that sha and restarts it. Build-args: `NEXT_PUBLIC_CPEDGE_URL=https://api.test.hyperme.sh` and `NEXT_PUBLIC_KEYCLOAK_ISSUER=https://auth.test.hyperme.sh/realms/controlplane`.

Gateway: `NEXT_PUBLIC_CPEDGE_URL` — same origin or CORS as configured in `docker-compose` (`CPEDGE_CORS_ORIGINS`).

Payments: the console calls **payment-service** (`NEXT_PUBLIC_PAYMENT_SERVICE_URL`, default `http://127.0.0.1:8003`) to list billing records and to pay Hypermesh leases in USDC. There is no card checkout. On the Base Sepolia test plane a lease can be paid from the test USDC credit. Keep `sk_` / `whsec_` on payment-service.

## Host installation approval

Approval links retain their destination through sign-in and Hypermesh enrollment.
Joining as a host enables both host and renter membership; once the marketplace
session is ready, enrollment returns to the pending request. The host is approved
only when its owner explicitly presses **Approve this host** on that request.
An authenticated visitor without a tenant can use **Continue host setup** without
losing the request URL.

Browser service calls default to `NEXT_PUBLIC_CPEDGE_URL` when it is configured,
including portal controls and API keys. Explicit service URLs remain supported;
localhost defaults apply only when no public edge or service URL is configured.
The public image must route these calls through the edge so it never asks for
access to services on the visitor's computer. The edge routes portal controls to
user-service. Deploy the edge with this route before deploying the frontend.

## Hypermesh navigation and accounts

Every dashboard route uses one console shell: a left navigation, a top bar with
the tenant switcher and account menu, and breadcrumbs. The platform owns the
Home, Monitoring, IAM & Admin, Billing and Settings sections
(`src/app/dashboard/platform-nav.ts`). Each product registers its section in its
own nav manifest (`src/app/dashboard/hypermesh/nav-manifest.ts`,
`src/app/dashboard/aiuditor/nav-manifest.ts`) and may add entries to Monitoring,
Billing and Settings. `src/app/dashboard/product-nav.ts` lists the registered
manifests. Merging, active state, breadcrumbs and validation live in
`src/lib/console-nav.ts`. A product section expands on that product's routes.
Product nav manifests and page frames (`app-shell.tsx`) import only their own
product, shared `src/lib` and `src/components` modules (for example
`src/lib/portal-grants.ts` and `src/components/brand-axes.tsx`).
`src/app/dashboard/product-boundaries.test.ts` fails on a cross-product import.

Both **Rent compute** and **Host compute** remain discoverable before
membership; the Rent and Host pages appear only when portal controls grant them.
Hypermesh routes do not load the platform administrator tenant directory or the
platform database account endpoint merely to open a dashboard, so the tenant
switcher and console-only entries are hidden there. The account page displays
the authenticated sign-in and links to the identity provider for profile and
security changes.

On `portal.hyperme.sh` and `portal.test.hyperme.sh`, old dashboard, register,
settings, marketplace and payment bookmarks redirect to the corresponding
Hypermesh overview, account, catalog or receipts pages. Other platform origins
retain their console. Membership and data failures are shown explicitly rather
than displayed as empty successful responses. These UI changes grant no extra
permissions; backend ownership and role checks still apply.

On narrow screens the console navigation sits above the page.
Membership errors never remove the host/renter entry points.

The portal records OIDC expiry and refreshes through Keycloak before expiry.
Refresh credentials stay in the encrypted Auth.js cookie and are never included
in the browser session response. Session checks run every minute and on focus.
Temporary refresh failures keep the refresh credential and retry after a short
backoff. A still-valid access token remains usable until its actual expiry; expired
tokens are withheld even during backoff. Rejected refresh credentials and
older sessions lacking refresh metadata require sign-in again. Recovery preserves
the current URL. Tenant sessions renew before their returned expiry and temporary
connection failures retry. Completing membership enrollment explicitly renews the
tenant session even when the selected tenant ID is unchanged.

Middleware verifies the encrypted session cookie without refreshing provider
tokens. Refresh is confined to the server session endpoint, avoiding independent
Edge and Node refreshes of the same credential. Concurrent refreshes within that
server process share an in-flight request.

Dashboard sessions recover automatically: temporary identity-provider failures retry after 30 seconds; expired sessions restart provider sign-in with the complete current return URL. A per-tab cooldown bounds redirect retries across page loads. Membership reads wait for the tenant session and retry failed reads automatically.

Background session refresh keeps usable dashboard content and its tenant token mounted. Initial loading without an access token still waits for authentication; sign-out clears tenant credentials.

An API 401 also initiates login recovery, even if the browser still considers its session authenticated. Host approval keeps its return URL and shows reconnecting status instead of a manual retry action. Permission denials (403) remain separate from expired authentication.
