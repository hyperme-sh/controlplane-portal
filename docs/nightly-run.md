# TEST browser run authority

`PORTAL_NIGHTLY_RUN_CONFIG` is absent by default. When configured, the existing
experiment API requires the controller-issued `__Host-nightly-run-grant` cookie
before dispatch. This setting is restricted to `https://portal.test.hyperme.sh`.
The production origin is rejected by configuration validation.

The JSON fields are `version: 1`, `owner: "portal"`, `origin`, `authOrigin`,
`ownerKey`, `controllerKey`, and `scopes`. Both keys are distinct private 64-hex
values. The Auth origin is an explicitly configured HTTPS origin. No key or
controller command is available to browser code.

Each suite scope contains `suite`, the Keycloak `subject`, `tenant`, `organization`
(or an empty string), `realm`, `issuer`, sorted `clients` and `origins`, and
`identities: {sea: []}`. Infra supplies these from declared TEST configuration.
The client rejects a different registered scope, run, generation or owner.

Auth's PostgreSQL registry durably admits each request before native work and
tracks completion after the response body finishes. A failed or unknown native
operation remains pending. No timeout clears it. The private controller endpoint
`POST /api/internal/nightly-run` authenticates raw JSON with
`X-Nightly-Controller-Signature` before forwarding register/status/seal/retire.
The separate `X-Nightly-Owner-Signature` authenticates server calls to Auth.

Auth.js session, consent and display tokens carry the authenticated original
`nightly_run: {run, generation}`. Their verifiers consult the owner registry on
every use and reject missing, terminal or mismatched bindings. A new run grant
cannot relabel an older token. Portal identity assertions carry the same
original binding. Accepted telemetry includes run/generation correlation and is
retained; terminalization does not erase business output. Outbox delivery remains
inside the admitted native request and its completion is awaited.

All experiment actions on the configured TEST origin require admission, including
anonymous consent. Missing identity cannot distinguish an anonymous fixture from
an unrelated browser. Existing production behavior remains unconfigured. Other
registered runs have independent authority and are unaffected by retirement.

Unit/contracts substitute only the HTTP registry and exercise real signed native
cookies. Auth separately tests its actual durable transition code. Infra #1635
owns the complete owner composition; this component alone cannot release global
ownership. No activation is performed by this change.

Provider exchange and refresh use Auth.js customFetch and forward only the grant
to the configured native issuer. Auth relay forwarding keeps the grant separate
from tenant credentials. Edge dashboard admission consults the native Node session
endpoint so it cannot accept a retired encrypted session from a local cache.
Outbox records retain their original run; legacy records are never retroactively
bound. Accepted telemetry stays retained and carries run correlation.
