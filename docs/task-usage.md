# Portal task usage

The recipe editor can read actual task usage from the assigned Conductor after
its owner-bound query contract is installed (Conductor #94). This is separate
from the new-task estimate. Measured provider counts, held reservations and
remaining allowance are displayed separately. An unknown outcome retains its
hold; an exhausted balance is zero. Missing limits and unknown input holds are
labelled explicitly. Reads never dispatch a model or reserve tokens.

Both `PORTAL_CONDUCTOR_USAGE_ENABLED` and public display setting
`NEXT_PUBLIC_CONDUCTOR_USAGE_ENABLED` default off. Nothing here installs
credentials or activates a service.

`PORTAL_CONDUCTOR_USAGE_BINDINGS` is a JSON array of at most 64 assignments:
`tenant_id`, `organization_id`, `owner_id`, `endpoint`, `token_env`. IDs are
canonical nonzero UUIDs. Endpoint is a fixed HTTPS origin without credentials,
query or path. Each distinct owner scope has a dedicated token referenced by
`PORTAL_CONDUCTOR_USAGE_TOKEN_...`; secrets must be distinct, 32–4096 printable
ASCII characters, and match the Conductor's dedicated query assignments.
These are separate from proxy/recipe credentials and never reach the browser.

The browser sends only selected tenant/organization and task ID. The backend
requires an Auth.js session, same-origin POST and tenant-session bearer, then
asks User's existing billing-context authority to verify current membership.
It checks the nonce, authenticated subject, tenant, organization and freshness,
and uses the returned canonical `user_id` as `owner_id`. The OAuth subject is
not an owner ID. Missing, stale or mismatched authority refuses before querying
Conductor. Only the dedicated query token goes to Conductor; tenant bearer
credentials go only to User. Responses are bounded, strictly parsed and private
no-store. Missing or inaccessible tasks are unavailable, never zero usage.

Account/scope changes cancel pending reads and discard old results. The reader
has no polling, persistence or automatic retry. No task list or broader account
analytics are exposed. Unit and contract tests cover authority, isolation,
credential separation, cancellation, bounded counts and allowance consistency.
