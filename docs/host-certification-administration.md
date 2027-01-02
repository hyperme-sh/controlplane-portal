# Live host certification administration

The network administration overview links to **Host certification** at
`/operator/hosts` and **Benchmark review** at `/operator/benchmarks`. Both use
live tenant-scoped owner APIs. Unimplemented directory, audit and other prototype
screens remain unavailable; no simulated admin controls are enabled.

A host card separates:

- the current host certificate, inventory match and 24-hour expiry;
- heartbeat freshness, selling posture and scheduling holds;
- the latest submitted benchmark and its approval receipt;
- the latest certification job, dispatch explanation and missing retained reasons.

Expand the v3 benchmark on a host card to see the approved runtime image tag
reported by Plane. An observed digest appears separately for diagnostics when
available. Older results may show only a digest and “Tag not reported.”

An approved reference is not a host certificate. A failed check timestamp is not
shown as a certificate acceptance timestamp. A stale green row or mismatched
inventory is not displayed as a current certificate. These distinctions matter
when a benchmark is approved after a host's compact test has already failed.

Program operators can select a matching pinned catalog model and authorize a
measurement run through the existing qualification API. The UI displays the actual
run ID and host command. This creates a plan; it does not remotely run a command,
re-enroll a host or import an arbitrary local report as trusted evidence. A request
with an ambiguous outcome retains its run ID and selected model for retry,
including across routine token-renewal remounts. Non-secret run identities and
continuation details are scoped to the native account and tenant in tab storage;
account/network changes and sign-out clear the previous scope. Credentials are
never stored in this cache. Up to 25 catalog recipes
per class are considered on each page; incomplete recipes are omitted.

Operators with the existing resolution permission can request a certification
window through the existing override API. The portal always sends `preempt:false`;
it never interrupts a paid lease, changes selling state or claims that a queued job
is a passing certificate. Pending work, loaded models, live leases, stale heartbeat,
holds and unsupported certificate evaluators disable the remote request. The
owning API revalidates conditions when an action is submitted.

Permission and tenant checks remain enforced by the existing APIs. No new role,
account grant, human-approval prerequisite or GitHub approval requirement is added.
The admin and benchmark pages link to each other, and the authenticated dashboard
navigation exposes both entries when the current session has program access.

The companion plane API `GET /api/v1/hypermesh/host-qualification/hosts` must be
deployed before the host page works. The page shows an explicit availability error
when that API is absent. Portal and plane publication/deployment are separate from
source qualification and need their normal owner-managed release path.

## Current limitations

Native Mac local measurement collection is implemented, but native certificate
issuance and authenticated local-report submission are not supplied by this UI.
The Mac card explicitly reports the evaluator gap rather than offering a fake
approval or passing certificate. Historical local files do not silently appear in
the benchmark queue. Physical acceptance and sustained hardware performance remain
separate from these measurements and admin actions.
