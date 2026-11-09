# Account closure owner adoption

The Portal imports the closure UI from historical Panopticon source `a78e267be69af4a4fd49d2dc406b2478279fc7af`, reconciled with the immutable user-service reference in `contracts/account-closure-owner.json`. That file identifies a reviewed API contract, not a deployed-service pin or runtime acceptance receipt. The browser sends the original native account bearer to the explicit public user-service/edge URL. It never uses a tenant exchange token, reader secret or private authority URL for these actions.

UI visibility defaults off and uses only `NEXT_PUBLIC_ACCOUNT_CLOSURE_ENABLED` in the existing runtime public configuration. Backend authority/action/enforcement configuration remains private, independently gated and unchanged. Native role/audience inspection only hints operator navigation; the owning API verifies signature, issuer, audience and account-closure authority. Ordinary tenant/network administration never grants global closure through this UI.

The request/logout owner stays above account-page and authority-scope remounts. Pending requests hide the page and suspend session recovery while preserving the current scope/cache. Accepted responses fence the subject, clear caches and finish native logout. Rejected, malformed, aborted and different-account responses do not clear a replacement account. The configured and legacy exchange paths both refuse credentials for a retired subject.

## Historical change reconciliation

| Historical change | Native owner adoption |
| --- | --- |
| #639 / #655 host registration and discovery | Native request-specific approval replaces the old token-mint path. Portal `2282892b14f3515fdad54b72445b61d3a7fa3333` and `2d538e45397bffec0ce21e5ca175ec5813140a0c` contain the handoff and authenticated HTTP regression coverage. |
| #657 / #667 primary setup guidance | `host-enrollment-guide.tsx` explains installation approval as the normal path. HTTP tests assert no device token is minted while approving/denying a request. |
| #658 Apple silicon enrollment-only class | Existing `darwin-arm64-lab` metadata and approval/deny HTTP cases are retained; no physical qualification, model support or selling activation is inferred. |
| #671 disabled human/AI closure operators | Provisioning belongs to Keycloak. Owner #24 merged at `05b79119e0447759f3ffd2026902f661eae78fd0`, with native disabled-client/grant/refusal qualification. Portal provisions no identities or privileges. |
| #673 closure confirmation/operator UI | Adopted here with canonical spanopticon claim/audience hints, explicit public owner routing, runtime visibility and scoped-session/logout ownership. |
| #721 request-specific host setup | Existing native approval routes and tests are retained; Portal #14 tracks its remaining owner/live acceptance. |

Local synthetic UI/HTTP checks, backend source/wheel/rebuilt-sdist qualification, merged source, deployed selection and live acceptance are separate evidence. The current backend reference passes 743 tests in each source/wheel/rebuilt-sdist context at user-service `17b11625766e6ceb2c631f58d02211d776f94bae` (service run 42549740093). This does not claim the browser was exercised against that installed service or a deployed private authority. Portal #3 and #14 retain broader runtime/site-flow gates; no shared TEST account, hold or closure action is executed for this adoption.
