# Portal support browser checks

Infra owns the CI job, native provider sign-in and logout, fixture mail
delivery, and removal of run-owned fixture records. After the Portal and
support owner are deployed to TEST, the job imports
`scripts/support-browser-journey.mjs` from the checked-out Portal source and
calls `qualifyPortalSupport`.

The caller provides these explicit bindings.

- `tenant` and `foreignTenant` identify the customer workspace and a workspace
  the customer cannot access.
- `customer`, `operator`, and `peer` each contain a Playwright `page` and its
  expected native `subject`. Each page comes from a separate browser context
  signed in through the existing TEST provider. The customer and peer are
  distinct members. The operator has current network administration authority
  for the same workspace.
- `exerciseMail`, if supplied, accepts `{ caseId, label, outboundBody }`.
  It observes the actual outbound delivery to the approved fixture mailbox,
  submits its synthetic inbound reply through the support transport, and
  returns the inbound text after the case owner records it. Run with a
  verified native customer email that belongs to that project-controlled
  fixture. Without this callback, the result reports the email check blocked.

Missing or mismatched native identities or scopes stop the check. The driver
opens and reads a private case, checks peer and workspace refusals, claims it
in the operator queue, replies, and verifies the customer can reopen it.
The email check asserts the outbound status and the inbound message on that
same case. Routine PR CI checks syntax only. The native browser check runs
through Infra's TEST qualification in CI.
