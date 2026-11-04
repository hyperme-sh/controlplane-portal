# Host setup browser continuation

Native registration starts at the portal's
`/dashboard/hypermesh/host/connect/<request UUID>` page. Normal portal sign-in and
host joining preserve this path. The page opens the configured Keycloak issuer's
device verification page in a second window after a user gesture. The owner enters
the terminal's user code there. The portal checks only the fixed installation UUID
with the current browser tenant session, every two seconds for up to ten minutes.
A not-yet-created owner-scoped request returns 404; a different owner or tenant
also cannot see it. Other errors stop polling and direct the owner to the terminal.

When the installer has authenticated and created that exact request, the page
closes the sign-in window where supported and navigates to the existing review
page. Approval remains an explicit browser decision. No device token, owner
identifier or user code is carried in the setup URL. There is no arbitrary return
URL, shared cross-domain cookie, latest-request lookup or native self-approval.
Parallel installation pages each retain their own UUID and window handle.
The sign-in window retains its opener only for the server-configured issuer,
so completion can close it and reveal the approval page. There are no URL-supplied
sign-in destinations or message-based approval decisions. The popup-blocker
fallback still uses `noopener noreferrer`. Browser isolation policies may detach
the handle; failure to close it never blocks approval navigation or the terminal
fallback.

A two-origin Chromium fixture on November 3, 2026 verified the sign-in window
closed and the original tab continued to the exact request's approval route after
synthetic sign-in. This used the actual component with synthetic account/API
boundaries, not live credentials or owner approval.

The CLI keeps the direct verification instructions and prints the actual approval
URL after sign-in creates the pending request. This is the fallback when popups
are blocked, the browser cannot close the child, or the handoff expires. Deploy
this portal change before releasing the matching CLI. Existing approval links
continue to work. When an expired or denied request is replaced, the installer
prints the current setup URL and approval fallback for the new UUID. Use the new
setup link rather than the earlier request-specific page.

The native setup-session exchange checks the active, subject-bound host member
through the existing tenancy contract, including durable host groups. Legacy
members with no direct role can therefore obtain only the narrow host-setup
session after a host grant. Generic tenant switching still requires its normal
resolved role. Inactive, closed, unbound, foreign-subject, foreign-tenant and
renter-only memberships cannot use this exchange. Tenant bans still apply.

Validation uses disposable database and browser fixtures. It is not live Mac
acceptance. Hypermesh-host #161 stays open until real owner approval, server-side
reinstall retirement, fresh heartbeat and paused experimental-class readback pass.
Physical acceptance remains false.

Deployment also requires anonymous GET routing for the signed Darwin arm64
installer/agent and platform metadata. The edge permits those exact published
artifact names alongside the Linux variants; mutations, unsupported targets and
private files stay authenticated. Verify the real public download path after
deployment, not only GitHub release publication.
