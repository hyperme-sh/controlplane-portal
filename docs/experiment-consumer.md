# Portal experiment consumer

The default-off consumer renders `workspace-welcome` on the public welcome page
and authenticated dashboard. Its compiled variants are `control` and `welcome`;
its only named conversion is `workspace_opened`. The dashboard emits that
conversion after a visible heading exposure. The public page never emits it.
Neither caller identity nor browser error totals are accepted by the API.

Set `PORTAL_EXPERIMENTS_ENABLED=1`, exact HTTPS origins
`PORTAL_EXPERIMENT_ORIGIN` and `PORTAL_EXPERIMENT_USER_ORIGIN`, and
`PORTAL_EXPERIMENT_DEFAULT_TENANT` for the anonymous landing tenant. Set
`PORTAL_EXPERIMENT_BINDINGS` to a JSON array (at most 16 entries) with these
fields per tenant:

| Field | Meaning |
| --- | --- |
| `tenant` | Nonzero tenant UUID |
| `secret` | Unique 32-byte root encoded as 64 lowercase hex characters |
| `previousSecrets` | Up to three previous roots for bounded rotation |
| `publicKey` | Tenant-owned Ed25519 configuration verification PEM |
| `storageOrigin` | Exact HTTPS private Storage origin |
| `cacheKey` | Read-only `storage:experiments:portal:cache:read` credential |
| `outboxKey` | Separate `storage:experiments:portal:outbox:read/write` credential |
| `primaryConnection` | Primary first-party Application Insights connection string |
| `secondaryConnection` | Optional second connection string, or null |
| `primaryV2`, `secondaryV2` | Explicit named-conversion support booleans |

Credentials and roots must differ across tenants and purposes. Store the
bindings in private deployment configuration; never expose them through public
runtime settings. No GrowthBook admin, flag-signing, metrics-query, ingestion or
registry credential belongs in the consumer. The User request carries the
server's verified native access token, never a caller-supplied token or tenant
header. Every authenticated request checks selected-tenant membership through
`/api/v1/authority/contexts`. Anonymous use is limited to the default tenant.

Each tenant owns an immutable provider instance and independent storage
credentials. Configuration refresh is bounded to 30 seconds and signed snapshots
expire within 300 seconds. Invalid, disabled or expired configuration returns
control. Active assignments retain their hash and key version through sign-in,
rotation and restart. A tenant switch clears browser state and revokes the old
pending queue before accepting new consent. Tenant membership is checked before
any selected-tenant configuration read.

Consent, assignment and anonymous cookies use `__Host-`, Secure, HttpOnly,
SameSite=Lax and Path=/ without Domain. Consent expires after 24 hours; assignment
cookie expiry never extends it. The page returns to control at the earliest
configuration, consent or native-session expiry. Withdrawal remains available
when evaluation is disabled. It removes pending events and stores a bounded
revocation marker to prevent stale tabs from resuming delivery. It does not
claim to erase already ingested analytics. The Core retention worker owns
expired provider records.

Both sinks use the same stable envelope UUID. Per-sink progress survives process
restart and retries. Conditional 30-second claims prevent overlapping requests
from sending the same pending sink concurrently; a crashed claim expires. Claim
markers are reserved strings in the existing v1 progress array, preserving the
Storage wire contract. Completed rows are reclaimed only at the 64-row bound;
recent completed IDs still suppress retries and pending rows are never evicted.
Retries older than that bounded history and an ambiguous transport completion
can still repeat an ID, so analytical queries must deduplicate stable event IDs. Only exposure v1 and capability-advertised named conversion
v2 are produced; legacy conversion v1 is unchanged. Raw native subjects,
cookies, IP addresses and user-agent strings are excluded from event payloads.
Trusted guardrail inputs belong to Core #49 and its separate server/platform
measurement channel; browser reports cannot disable flags.

## Scheduled browser handoff

`scripts/test-experiment-browser.mjs` accepts only the central Infra scheduled
workflow, `hyperme-sh/controlplane-portal` main and suite `flags-portal-browser`.
It uses real product pages and provider forms in a fresh browser context. It
never injects bearer tokens, session cookies or storage state. The private
owner-only fixture contains version 1, `site_origin`, `tenant`,
`expected_subject` and `login` with exact URL/origins, named credentials and
bounded fill/click steps. The fixture tenant must be the anonymous default and
the normal signed-in landing tenant; use a declared TEST identity with native
membership. The locked browser version is Playwright 1.58.2.

The harness checks anonymous visible exposure, native sign-in continuity,
workspace conversion attribution and browser refresh continuity. It confirms
consent withdrawal before teardown. Only case outcomes reach stdout;
pseudonymous action IDs go to a separate mode-0600 observations file for the
isolated telemetry verifier. Never upload either private file. Unavailable
fixtures produce a blocked result with exit 78, never a successful skip.

Infra #923 owns registration, private fixture setup/readiness/cleanup, separate
first-party sink queries, controlled process restart, cache expiry/recovery and
combined cross-tenant scenarios. This owner harness does not claim those
remaining combined checks are complete. No nightly is manually dispatched.

A primary-only version 1 fixture remains supported: its original four journeys
and independent sink checks run, while the four secondary cases are blocked.
The extended version 2 fixture requires an `isolation` object
with a second distinct tenant, native expected subject and bounded provider login
steps. Both people must have their own declared tenant access and neither may
have the other's membership. Provisioning remains separate; missing inputs or
second-tenant readiness block the new cases rather than pass. The existing
inactive isolation fixture is not activated by this harness.

The same-origin fixture must expose the product Current tenant selector with
the second declared tenant available. The browser selects it before consent;
a deployment without that selector blocks readiness and must not use injected
local storage to bypass selection.

The second browser signs in through provider forms, observes its own accepted
visible exposure, then both native sessions exercise the public consumer route.
Foreign signed displays must return 400; valid fresh authority denying foreign
tenant selection returns 403. An outage/malformed authority remains 503 and is
never accepted as denial. Both original scopes must still evaluate with their
original cohort after refusal. Each browser withdraws only its own consent.
No account, grant, tenant or shared flag is changed by the harness.


The scheduled primary browser also requires the declared `workspace-welcome`
policy to yield `welcome`, observes its visible heading before the actual
server-supplied display deadline, takes only its disposable browser offline,
and requires the control heading after expiry. Restoring networking must recover
the same cohort and treatment with a renewed deadline on the same page. There
is no route fulfillment, injected clock, reload or shared policy mutation during
this probe. Fractional native-session deadlines are supported. This runs before
secondary tenant readiness, so deferred provisioning does not suppress it or the
primary sink checks. A control-only policy fails the expiry case explicitly.
This is browser display expiry; it does not qualify a cache-server outage.
