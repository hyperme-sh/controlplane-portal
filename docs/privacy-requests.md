# Portal privacy requests

The root layout renders public Privacy, Terms and Privacy requests navigation outside the session providers, including on missing-page screens. `/privacy` and `/terms` redirect to the canonical Hypermesh policies. `/privacy-requests` documents the approved email and postal request methods and is outside the authenticated dashboard middleware.

The policy source is `hyperme-sh/hypermesh/content/legal/hypermesh-privacy-2026-11-16.mdx`, published through Hypermesh #91. Fyber Labs TN LLC remains the operator. This change adds no tracking, cookies, request database or automatic transmission of account information. Request handling remains the manual process described in that policy, including identity verification, response timing and Virginia appeals.

Track deadlines from the day the request arrives by either published method. Acknowledge a California request to know, correct or delete within 10 business days. Describe how verification works and when to expect a response. Respond within 45 days or send the reason for any permitted extension within the original 45 days. For Virginia denials, include how to appeal. Send the appeal outcome and reasons in writing within 60 days, and include the Attorney General complaint route if the appeal is denied. Use only information needed to verify the request.

Timing follows [California's regulations, § 7021](https://cppa.ca.gov/regulations/) and [Virginia Code § 59.1-577](https://law.lis.virginia.gov/vacode/title59.1/chapter53/section59.1-577/).

Authenticated profile/security controls and the existing guarded account-closure control remain unchanged. The manual request route also supports access, portability and deletion when in-app closure is disabled; it does not enable that control.

Login and signup continue to redirect to Keycloak. The pre-account Privacy/Terms links and 18+ notice in the separately owned theme are tracked in https://github.com/hyperme-sh/controlplane-keycloak/issues/34. Portal footer text does not establish completion of that theme change.
