# Human feedback in Portal

Portal #151 is the web slice of Hypermesh #79. The responsive form at
`/dashboard/hypermesh/feedback` starts locally off, requires explicit human-report
consent and sends only the confirmed minimized preview. Drafts remain in memory;
no automatic attachment or report collection is included. Reopening the form
requires another local opt-in even if intake still holds consent. Account,
workspace or credential changes remount it and discard drafts and pending state.

The server route uses the existing Auth.js session bearer, never a browser-supplied
credential or manual JWT. Configure `PORTAL_FEEDBACK_ENABLED=true`, an HTTPS origin
in `PORTAL_FEEDBACK_INTAKE_URL`, and the canonical HTTPS `AUTH_URL` only through the
deployment owner. Defaults refuse. The intake component route is fixed to `portal`.
Every mutation carries the opaque account/tenant/device scope returned with the
initial consent read; a changed credential scope refuses even while a request is
in flight. The selected workspace must equal the credential's tenant claim, subject must
match the session account, and a signed device claim must be present. Intake owns
signature/issuer/audience and database membership validation. A missing or
incompatible credential remains unavailable; this change does not mint a device
claim or substitute another tenant's credential. Redirects, arbitrary request
paths, attachments, provider diagnostics and direct GitHub calls are refused.

The form minimizes known private patterns before preview; the server refuses
non-minimized text. Intake applies its own fuller scrub and human vetting. No
automatic anonymization guarantee is made. Failed sends retain one in-memory
idempotency key and exact report for explicit retry. Withdrawal stops locally
immediately, removes drafts and retry state, and synchronizes the intake revision.
A late successful opt-in is withdrawn at its returned revision and cannot reopen
local collection, including after unmount when withdrawal was explicitly requested.
Unknown remote outcomes remain visibly unconfirmed. An unchanged off revision
cannot fence a still-pending grant because intake treats unchanged decisions as
no-ops. Users can refresh availability and make a new explicit opt-in decision;
this does not falsely confirm the earlier withdrawal. Idempotent report retries
also accept states progressed by human review. Withdrawal
cannot recall a report already accepted before it. Access/deletion use the existing
privacy contact route; the form does not claim deletion of remote copies.

Remaining parent scope: native desktop and phone widgets, issuer/device claim
composition for the existing OIDC and opaque Plane credential families, configured
intake membership/destination and scheduled composed coverage. No configuration,
identity, listener, collection or production activation is included. Unit tests use
fake sessions and recording transports; they do not establish deployed acceptance.

Static component rendering with synthetic text (not a deployed session):

![Human-report form and local preview](feedback-preview.png)
