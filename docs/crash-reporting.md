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
