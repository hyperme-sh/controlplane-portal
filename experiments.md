# Hypermesh experiment identity

`POST /api/experiments/hypermesh-session` supplies short-lived attribution from
Portal's verified Auth.js session. It is disabled unless
`EXPERIMENT_IDENTITY_ENABLED=1`. Configure these server-only values:

- `EXPERIMENT_PORTAL_ORIGIN`: exact HTTPS Portal origin.
- `EXPERIMENT_HYPERMESH_ORIGIN`: exact HTTPS Hypermesh origin allowed by CORS.
- `EXPERIMENT_HYPERMESH_TENANT`: nonzero deployment tenant UUID.
- `EXPERIMENT_IDENTITY_KEY_FILE`: absolute path to a private Ed25519 PEM, owned
  by the process user, with no group/other permissions or links.

Supply the corresponding public key to Hypermesh's experiment consumer. The
endpoint grants no API access and does not return native access tokens. Its
signed assertion binds the account subject (or confirmed anonymous state),
tenant, browser challenge, issuer and audience for exactly 60 seconds. An
invalid, expired or unrefreshable session fails closed; an unrecognized session
cookie is not treated as anonymous. Existing Auth.js renewal and read-only
cookie policy remain in effect.

Portal and Hypermesh must use HTTPS origins on the same browser site so Portal's
existing SameSite cookie can accompany the credentialed request. Cross-site
cookie restrictions must not be bypassed by weakening session-cookie settings.
Foreign origins are rejected before authentication and cannot read assertions.
The caller provides only a UUID nonce, never an account or tenant identity.

The route has bounded request size, time and concurrency. Configuration errors
and key failures return redacted responses. Activation requires the separately
provisioned private key and matching product configuration. This change does
not activate experiments or implement Portal's own experiment consumer (#98).

Unit contracts cover signed claims, expired/anonymous sessions, origin checks,
key-file protections, request bounds, and preservation of renewed session
cookies. Browser scenarios belong to the scheduled central CI batch (#923).
