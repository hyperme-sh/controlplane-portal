# Portal privacy requests

The root layout renders public Privacy, Terms and Privacy requests navigation outside the session providers, including on missing-page screens. `/privacy` and `/terms` redirect to the canonical Hypermesh policies. `/privacy-requests` documents the approved email and postal request methods and is outside the authenticated dashboard middleware.

The policy source is `hyperme-sh/hypermesh/content/legal/hypermesh-privacy-2026-11-16.mdx`, published through Hypermesh #91. Fyber Labs TN LLC remains the operator. This change adds no tracking, cookies, request database or automatic transmission of account information. Request handling remains the manual process described in that policy, including identity verification, response timing and Virginia appeals.

Authenticated profile/security controls and the existing guarded account-closure control remain unchanged. The manual request route also supports access, portability and deletion when in-app closure is disabled; it does not enable that control.

Login and signup continue to redirect to Keycloak. The pre-account Privacy/Terms links and 18+ notice in the separately owned theme are tracked in https://github.com/hyperme-sh/controlplane-keycloak/issues/34. Portal footer text does not establish completion of that theme change.
