# Portal crash reporting

The portal sends a closed `portal.crash.v1` projection to the existing Azure
Application Insights resource. Configure `APPLICATIONINSIGHTS_CONNECTION_STRING`
on the server with that resource's instrumentation key and regional HTTPS
`IngestionEndpoint`. No connection string is sent to browsers. Set the public
runtime `NEXT_PUBLIC_PORTAL_RELEASE_VERSION` (semantic version or full source
revision) and/or `NEXT_PUBLIC_PORTAL_RELEASE_COLOR` (blue, green, canary, stable,
test or control). Browser bundles also embed the build source revision (from
`GITHUB_SHA`, `GIT_SHA`, or the build checkout), so a root-layout failure before
hydration still identifies the failing bundle. Deployment tags already read by
the browser survive replacement of the layout. These label the running build; they do not pin its TEST channel.

Browser unhandled errors, unhandled promise rejections and React recovery
boundaries submit fixed categories to `/api/diagnostics/crashes`. It accepts only
same-origin JSON, caps streamed bodies at 2 KiB and three seconds, and limits each
server process to 120 reports per minute. It requires no session so sign-in and
sign-out failures can report. Browser reports remain untrusted client signals.
The endpoint returns 503 when ingestion is unavailable and 429 when limited.

Next's request-error hook reports server failures. Node's fatal-exception monitor
also writes the same safe record to the platform console sink, because a fatal
exit cannot wait for network ingestion. It does not override process termination.
The deployment must keep its existing Azure Monitor console-log routing enabled.

Service responses with status 500 or greater report their fixed service name and
`X-Service-Version` / `X-Release-Color` response headers. Cross-origin service
responses must expose these headers through CORS. Transport errors retain only
their service association. No global last-request state is used: an unrelated
concurrent request must not inherit another request's canary color.

`attribution=complete` requires a valid portal tag and a valid associated upstream
tag. Missing, malformed, inaccessible or unrelated tags produce `incomplete`,
including generic crashes with no known upstream. A cutover query must treat
incomplete attribution and unavailable reporting as missing coverage, never as a
clean canary result. The reporter does not perform cutover or promotion.

Reports contain no raw messages, stack traces, URLs, request headers, identifiers,
cookies, prompts or message bodies. Azure receives a fixed exception type and
category, approved release fields, and a zero IP override. The server does not
forward the browser's IP or user agent. No automatic SDK collection is enabled.

Unit and contract checks cover schema rejection, tags, sanitization, transport,
listener removal and endpoint bounds. Browser journeys remain in central nightly.

Protocol references: [Azure connection strings](https://learn.microsoft.com/azure/azure-monitor/app/connection-strings),
[Azure telemetry ingestion](https://learn.microsoft.com/en-us/troubleshoot/azure/azure-monitor/app-insights/telemetry/investigate-missing-telemetry),
and [Next request-error instrumentation](https://nextjs.org/docs/15/app/api-reference/file-conventions/instrumentation).

## Optional GlitchTip browser category

This is separate from the Azure canary path above. `PORTAL_BROWSER_CRASH_ENABLED`
defaults off. The feedback page contains the optional crash category with its
fields, destination, retention and withdrawal controls. No error object is read by
the consented reporter. Only fixed error categories are collected after consent;
there is no disk queue, offline delivery or automatic retry. A local withdrawal
stops capture before server synchronization; failed synchronization is explicitly
shown as unconfirmed. Session/tenant changes invalidate pending operations. A minimal account/workspace-scoped local refusal marker prevents an unconfirmed withdrawal from re-enabling capture after reload; it contains no token or report contents.

The same-origin `POST /api/diagnostics/browser-crashes` endpoint authenticates the
Auth.js server session and derives the canonical account and tenant from its
issuer token. `X-Tenant-ID` only cross-checks the selected workspace. It refuses
unbound tenants, mismatched subjects/issuers, expired sessions, arbitrary fields
and browser-supplied event IDs, times or identity. A server session token is never
forwarded to the broker. General machine credentials never reach browser code.

Server-only configuration (no values provisioned by this change):

- `AUTH_KEYCLOAK_ISSUER` and HTTPS `AUTH_URL` must match the authenticated session.
- `PORTAL_CRASH_PLANE_ORIGIN`: fixed HTTPS Plane origin.
- `PORTAL_CRASH_BROKER_ORIGIN`: fixed HTTPS private GlitchTip operator origin.
- `PORTAL_CRASH_MACHINE_TOKEN`: enrolled Portal backend machine credential.
- `PORTAL_CRASH_DEVICE_ID`: the backend's canonical enrolled device UUID.

The backend sends its machine credential only to Plane's `/api/v1/hypermesh/agent/crashes/browser-grant`.
Plane must explicitly allow its tenant/device/issuer tuple. The exact-command grant
is sent only to the broker's `/api/crash/browser` with unchanged command bytes.
Scope hashes bind the session and backend, so old browser state cannot authorize a
new session. The broker independently enforces current category consent and the
declared per-account project, and records original capture time before forwarding.
Reports expire within seven days. No provisioning, key, project, identity mapping
or collection switch is enabled here. Plane #197 and Infra #1893 are prerequisites.

### Scheduled browser driver

`nightly/browser-crash.mjs` is invoked only by the owning CI adapter. It reads the
private `PORTAL_CRASH_BROWSER_FILE` containing `{version:1,origin,disabled_origin,cookies}`;
`cookies` contains two isolated Auth.js account cookies. It exercises the real
consent UI and listeners and emits only fixed case results with the successful server-created `event_id` (or null if unavailable).
The adapter independently checks backend event count, account isolation and private
marker exclusion. Synthetic issuer/session and enrollment substitutions must be
reported as isolated protocol qualification; they are not public login or deployed
identity qualification. The driver never receives machine, broker or database keys.
No screenshots, traces or raw exceptions are written. It is not a manual host test.

The scheduled browser adapter must install its private CA into the isolated browser trust store before launching the driver. Certificate validation stays enabled; an untrusted TLS peer fails setup. The driver never enables blanket certificate-error bypass.
