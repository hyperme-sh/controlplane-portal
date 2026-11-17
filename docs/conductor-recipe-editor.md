# Conductor recipe editor

The AI page imports and downloads `hypermesh.conductor.recipe.v1`. It preserves
per-tier model IDs, output/context limits, task limits and `required_capabilities`.
Required capabilities are requirements, not a claim that a deployment supports
them. Conductor validates them against its configured model/runtime/protocol
record and requires each feature to be verified. Invalid imports preserve edits.

The feature names follow Conductor's `internal/capabilities/capabilities.go` contract:
chat, streaming, tools, structured_output, image, embeddings and ocr. Runtime
validation remains authoritative. No browser setting can override it.

Recipes may include cheap, frontier, or both tiers. Select only tiers configured
in the destination Conductor. An omitted tier stays omitted on import/export;
an included tier still requires a model and positive output limit. At least one
tier is required. Turning a tier off preserves its current edits for re-enabling
it, but excludes those settings from the downloaded file. Importing a new file
replaces the selection and clears values for omitted tiers. Task limits remain
independent of tier selection. Conductor still checks model and counter settings
against its endpoints configuration.

## Assigned configuration read

The AI page can explicitly read `/v1/config/policy` through Portal's authenticated
`POST /api/conductor/configuration`. It displays a snapshot without editing or
reloading Conductor. This path is disabled by default. No deployment settings or
credentials are provisioned by this change.

Deployment configuration, when separately authorized:

- `PORTAL_CONDUCTOR_READ_ENABLED=true` enables the server route.
- `NEXT_PUBLIC_CONDUCTOR_READ_ENABLED=true` displays the read button. This public
  switch alone grants no access.
- `PORTAL_CONDUCTOR_READ_BINDINGS` is a JSON array of at most 64 assignments. Each
  has `subject`, `tenant_id`, `organization_id`, `endpoint`, and `token_env`.
  The endpoint must be an HTTPS origin without credentials, path, query or fragment.
  `token_env` names a server secret beginning `PORTAL_CONDUCTOR_PROXY_TOKEN_`.
- `AUTH_URL` supplies the allowed HTTPS browser origin. The existing User service
  address supplies the current organization authority check.

An assignment explicitly grants one subject read access to one configured Conductor
for the selected tenant and organization. Provision it only for a Conductor whose
complete policy that subject may inspect. Membership alone does not grant this
access. Duplicate matching assignments fail closed. Assignment and proxy secrets
are never included in public runtime configuration or accepted from the browser.

Each read requires an authenticated Portal session and a tenant-session bearer.
Portal checks the existing User `/api/v1/authority/billing-context` contract for
current membership, matching subject, scope, request ID and a fresh observation,
then uses the separate server credential only with the assigned Conductor.
The browser bearer goes only to User. Redirects are refused; bodies and deadlines
are bounded; all responses are private and uncacheable. Revoked access fails on
subsequent reads. Scope and session changes discard pending or displayed assigned
snapshots. Failed reads preserve local imports and unsaved recipe edits.

This read grant does not authorize recipe writes, reloads or model execution.

## Remaining #41 work

Conductor currently exposes `/v1/config` and `/v1/config/reload` for its configured
local proxy. These return effective tier limits and reload an existing file.
They do not provide a tenant-scoped recipe write API, verified deployment catalog,
assembled-input preview or a portal task-usage query. The editor therefore does
not claim runtime validation, tenant persistence or an executable preview.

Before completing #41, the owning service contract must expose authorized recipe revisions
with conditional updates, return structured field refusals and verified model
capabilities/locality, and expose authoritative input/reservation/usage results.
No caller-supplied endpoint URL, shared proxy credential, browser-only tenant store
or invented token count should stand in for that contract. Add portal unit and
contract coverage for stale revisions, preserved edits and tenant refusal against
that owner contract. The central scheduled batch owns composed validation.

## Explicitly assigned server-file reload

The separate reload action calls Conductor's existing `POST /v1/config/reload`.
It rereads the file already configured on that server; browser drafts, endpoints,
file paths and secrets are never accepted as request data. It does not implement
a draft save or conditional revision update. Conductor's own validation remains
authoritative; its 400 rejection retains the previous revision.

Both `PORTAL_CONDUCTOR_RELOAD_ENABLED` and
`NEXT_PUBLIC_CONDUCTOR_RELOAD_ENABLED` default to false.
`PORTAL_CONDUCTOR_RELOAD_BINDINGS` defaults to an empty array and uses the same
subject/tenant/organization/HTTPS-origin shape as read assignments, but its
`token_env` must name a server-only `PORTAL_CONDUCTOR_RELOAD_TOKEN_*` secret.
Read assignments and read credentials never grant reload permission.
An explicit reload assignment authorizes mutation of that entire Conductor
instance, not a tenant-specific file within a shared instance. Assign only
subjects permitted to reload all its configured tiers; membership alone is
insufficient. This change provisions no bindings or credentials.

Each call checks same-origin JSON, the signed-in subject, an exact reload
assignment and fresh User authority before sending one bodyless server request.
Redirects, response sizes and deadlines are bounded. Cancellation or transport
failure after submission can leave the outcome unknown; it does not roll back
a reload. There are no automatic retries. Read the assigned configuration before
another reload after an uncertain result. Successful replies display the returned
recipe revisions at response time, without changing local drafts or pretending
other configuration/model snapshots have refreshed. Scope/session changes discard
results and abort pending reads; a mutation already received by Conductor may
still complete.

## Assigned model discovery

The same default-off assigned-read route accepts the closed `view: "models"`
selector and reads `/v1/config/models`. It uses the same current User authority
and deployment assignment as the policy view. The Conductor response schema is
`hypermesh.conductor.models.v1`, with at most cheap and frontier records. Each
record binds model, runtime revision and protocol to the record used by dispatch.
Missing or mismatched records are omitted. Each known feature has exactly one
state: verified, unknown or unsupported; omitted runtime feature declarations are
unknown. Configured context limits are policy, not measured capacity.

The user explicitly reads these records and may copy a model into its matching
draft tier only when chat and every draft-required feature are verified. Other
draft fields remain unchanged. This does not grant execution, authorize an
alternative endpoint, reload a recipe or save it remotely. Refresh removes old
choices immediately; failure and authority changes cannot restore stale choices.
An older Conductor that lacks the models route yields unavailable discovery while
existing policy reads and local recipe editing remain usable. No additional
model catalog or new runtime verification is implied.

## Runtime draft validation

The explicit validation button uses the existing default-off assigned-read grant
and current User authority. Portal sends only the draft recipe to authenticated
`POST /v1/config/validate`; it does not use the separately granted reload route.
Conductor shares its file-loader validation against copied active configuration,
without reading another file, modifying active limits, reserving tokens or
contacting model endpoints. The 64 KiB draft cap applies before forwarding.

The closed `hypermesh.conductor.recipe-validation.v1` response contains `valid`
and a fixed `field` identifier. Portal maps a refusal to a local field message;
parser text, configured private model IDs and file paths never cross this response.
Edits, imports, downloads and authority changes invalidate pending results. A
successful result applies only to that draft at validation time: it is neither a
save nor a guarantee against subsequent configuration changes. Assembled input,
remaining allowance and actual usage require separate runtime contracts.
