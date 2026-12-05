# Existing identity transfer

Owner: controlplane-portal #131; parent: hyperme-sh/spanopticon #85.

Account settings link to `/dashboard/hypermesh/account/devices`. The sender uses
an existing complete SociACL keyring JSON or unlocks a previously imported
keyring. The receiver requires WebAuthn PRF and Web Locks. Unsupported protection,
missing keys, missing configuration and unavailable owners produce explicit
failures. There is no identity generation or plaintext storage fallback.

## Audited account boundary

`src/auth.ts` and `src/lib/native-account-subject.ts` establish the native OIDC
account subject. `src/components/tenant-session-context.tsx` owns the existing
tenant session; `src/lib/tenant-context.tsx` owns tenant selection. No existing SEA
browser store or SEA login adapter was present in those paths. Email, wallet,
Keycloak subject and profile IDs cannot substitute for a SEA principal.

`src/lib/device-transfer/server.ts` requires that native session and independently
asks Auth `/auth/me` to authenticate the existing tenant bearer on every request.
The returned subject must equal the native account subject, its tenant must equal
the selected configured tenant, and both `auth:device:transfer` and
`acl:identity:transfer` scopes must be present. ACL then resolves that authenticated
person to the supplied SEA principal through its protected owner binding. Every
ACL request includes `X-Tenant-ID`; browser selections do not create bindings.

The BFF forwards public metadata and ciphertext only. Receiver relay operations
use their capability without forwarding the person bearer to relay storage.
URLs contain no key material. Origin, configured scope and account/config context
are checked before calls. Native OIDC login and tenant switching remain unchanged.
Account, tenant, organization or token changes dispose active transfers and clear
in-memory handles. A refreshed token requires starting or resuming again.

## Local keyring

`storage.ts` owns the `hypermesh-portal-identity` IndexedDB database. Its key is a
hash of verified person plus configured origin/scope/owner endpoints. One AES-GCM
encrypted row contains the complete keyring and receiver capability, with binding
as authenticated data. A PRF-derived nonextractable key never leaves memory.
The import and completion are one transaction under a Web Lock; a fresh owner
checkpoint is required after protection work and immediately before commit.
Conflicting keys or transcripts cannot overwrite an existing row. Exact retries
are idempotent. Reload reconciliation acknowledges the durable save without
importing again. Failed unlocking or owner authentication preserves stored bytes.

Storage success is separate from unlocking for the signed-in account. Unlocking
revalidates the complete keyring through SociACL and ACL and opens an in-memory
handle; it does not create a session, membership, role or grant. The local reader
adapter uses SociACL's historical decrypt API and still requires the caller's
authorized expected content scope. Shared UI states that copied SEA keys are not
independently revocable devices.

## Plane configuration contract

`PORTAL_DEVICE_TRANSFER_CONFIG` is server-only JSON with this schema:

```json
{
  "v": 1,
  "origin": "https://portal.example",
  "bindings": [{
    "scope": {
      "sourceOrigin": "https://portal.example",
      "destinationOrigin": "https://portal.example",
      "application": "hyperme.sh",
      "tenant": "00000000-0000-0000-0000-000000000001",
      "audience": "portal"
    },
    "auth": "https://edge.example/auth/sea-device-link/v1/",
    "acl": "https://edge.example/api/v1/acl/sociacl/device-transfer/"
  }]
}
```

These are schema examples, not provisioned fixtures. Up to 16 unique nonzero
UUID tenants are supported. Origins must be canonical HTTPS and both client
origins must equal the portal origin. Owner URLs are canonical HTTPS without
credentials/query/fragment and with the displayed path suffixes. Auth `/auth/me`
is derived from the relay base. Unknown tenants fail closed.

hypermesh-plane #141 owns routing, normalized ingress headers, configuration,
normal tenant bearer scopes and protected person bindings. Keep services on
moving TEST channels; exact revisions in `vendor/pairing/sources.json` identify
reviewed downloadable library bytes, not runtime service pins.

## CI and scheduled browser contract

PR CI runs unit and contract tests, including real SDK/SociACL complete-history
transfer, historical decryption, lost acknowledgement, protected storage and
person/scope refusals. Public synthetic owner vectors are fetched only in CI
from the fixed SociACL revision in `scripts/fetch-pairing-vectors.mjs`. The
test verifies their digests and parses them in memory.

Infra #1559 owns registration and the executable fixture setup, readiness and
teardown for `scripts/test-device-transfer.mjs`. Its absolute-path driver must
return two independent browser pages plus the functions consumed by
`device-transfer-scenario.mjs`: native person login for each context, source
complete-keyring unlocking, native PRF, camera scanning, and assertions for the
same principal, historical content, unchanged memberships/grants, and no import
after cancellation. Missing drivers or fixtures block. No preauthenticated
storage state, injected tokens, or substitute users. Run only through the central
scheduled batch; no manual shared TEST verification. The scenario covers camera
cancellation, camera-free file transfer, reload after lost acknowledgement and
separate unlocking. CI unit/contract checks do not claim configured plane or
scheduled browser readiness.
