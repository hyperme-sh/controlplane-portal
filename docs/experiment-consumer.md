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

## Private dependency measurements

Measurement activation remains disabled unless `PORTAL_MEASUREMENTS_ENABLED=1`.
No deployment configuration enables it in this change. The native runtime admits
measurement scope only after membership, displayed/retained assignment, consent,
and provider checks. Initial cache refresh, evaluation and withdrawal have no
variant measurement scope. These metrics describe telemetry-delivery dependency
availability, not session readiness.

`PORTAL_MEASUREMENTS_BINDINGS` is a bounded JSON array indexed by configured tenant.
Each entry has exactly `tenant`, `clientId`, `directory`, `endpoint`, `rule`,
`relayOrigin`, `secretFile`, `relaySecretFile`, and `sampleEvery`. The ingestion
endpoint and immutable DCR ID bind the server publisher. The relay is a private
HTTPS origin with its own 64-hex credential. Both secret files must be owner-only,
regular files. Tenant principals, rules, relay credentials and ingestion secrets
must be distinct, including from every tenant's current/previous signing and
storage keys. Nothing is exposed through `NEXT_PUBLIC_*`.

Core #96's platform operation is `portal-outbox-read`, fixed to GET at that
same tenant's storage origin plus
`/api/v1/storage/records/experiments/portal-outbox-`, with `sha256` suffix,
three-second native deadline and 64-KiB response bound. Platform credentials
fix tenant, audience `portal` and source through their separate DCR. Native
configuration fixes `workspace-welcome`, variants `control`/`welcome`.

The measurement UUID is newly generated, never copied from a browser event.
Rows exclude tenant/source, consent identifiers, record suffixes and payloads.
Returned ledgers pass native consent validation before scoped rows publish;
revoked or invalid ledgers discard the scope. Failures before a ledger returns
retain initially verified consent, subject to current session/provider/expiry
checks. Sampled requests never retry directly; the adapter owns their deadline.
The server publisher uses a separate bounded queue, never the measured outbox.
Missing observations cannot supply two-source corroboration. Existing nightly
barriers and moving TEST channels remain unchanged.

Unit tests substitute HTTP/provider transports explicitly. Shared composition
remains scheduled-only under Core #61 / Infra #1707. No provisioning, credential
creation, manual publication or activation is included.

## Private native session measurements

The optional server mediation of scoped/network session POSTs is disabled by
default. `NEXT_PUBLIC_PORTAL_SESSION_MEASUREMENTS_ENABLED=1` selects the same-origin
browser route; `PORTAL_SESSION_MEASUREMENTS_ENABLED=1` admits that route. Neither
setting is enabled here. The server destination is the exact HTTPS origin in
`PORTAL_SESSION_GATEWAY_ORIGIN`; clients cannot choose a destination. Marked CI
sessions retain their existing fenced route.

The server requires the native Auth.js session, matching native bearer, origin,
tenant header and a closed tenant/organization body. Auth remains responsible
for scope authorization. With the existing experiment/measurement switches also
enabled, only verified membership, retained assignment, active consent and a
healthy signed cache can select measurement. Unsampled exchanges execute once
against the fixed gateway. Sampled exchanges execute once through Core's private
relay; a relay failure never triggers a second direct exchange.

Core must explicitly bind `portal-scoped-session` and `portal-network-session` as
session POST operations at `/auth/scoped-session` and `/auth/network-session`,
respectively, with `forward_session_bearer=true`. This sends the native bearer
only to that configured Auth route. It does not forward browser cookies or CI
grants. Relay access remains separately authenticated. Tokens and tenant identity
never enter measurement rows. Consent is checked again before releasing staged
rows, including on transport failure; native authorization refusals suppress rows.
No deployment settings, source readers or activation are changed by this slice.
