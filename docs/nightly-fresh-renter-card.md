# Scheduled TEST renter card lease

Portal owns the executable for [Portal #287](https://github.com/hyperme-sh/controlplane-portal/issues/287). [Infra #4050](https://github.com/FyberLabs/infra/issues/4050) owns its registration in the natural `nightly-integration` schedule. PR CI uses `npm run test:nightly-context` for offline contracts.

## Scheduler interface

The scheduled batch invokes `node nightly/fresh-renter-card.mjs` from Portal main with `NIGHTLY_SUITE=portal-fresh-renter-card`, the Portal checkout identity and the original scheduled GitHub run context. A manual dispatch, rerun, pull request, or different workflow is refused before inputs are read. The runner needs Node from `.node-version`, the locked npm dependencies and the normal headless Chromium installation.

The scheduled caller provides these owner-controlled inputs.

| Input | Purpose |
| --- | --- |
| `PORTAL_FRESH_RENTER_DEVICE_ID` | The UUID of an existing, selling TEST lab host approved for the scenario. |
| `PORTAL_FRESH_RENTER_CATALOG_ID` | A certified, leasable catalog model available on that host. |
| `PORTAL_FRESH_RENTER_GATEWAY_REVISION` | The currently admitted TEST Gateway source revision whose owner contract is Ed25519-only. Read it from the deployment record for each scheduled run. The browser check uses it to verify `/version` before and after inference. |
| `PORTAL_FRESH_RENTER_ADDRESS_FILE` | Runner-private JSON containing only `line1`, `city`, `state` and `postal_code` for a synthetic United States billing address. |

The runner uses the existing shared TEST Portal, Keycloak, API edge, chat Gateway and Stripe sandbox. It uses the [Stripe sandbox Visa](https://docs.stripe.com/testing#cards), with the TEST publishable key and PaymentIntent binding checked before card entry. Leave live Connect transfers and payouts disabled. Keep browser debugging, traces and screenshots disabled.

Before signup, the executable verifies the deployed Portal uses shared TEST service URLs, scoped sessions and the certified model card reservation path. Internal quota and the hosted buyer-use flag select other reservation paths. The setup check fails before an account is created if either is enabled.

[Infra #4059](https://github.com/FyberLabs/infra/issues/4059) owns the TEST realm signup configuration. The runner uses ordinary registration with a randomly generated TEST renter and accepts the realm's 18+ action. It then joins as a renter and selects the existing lab host through the certified model's reservation page. Lease verification, cleanup and inference renew the renter’s existing account and organization scope. The model request uses that renter's scoped authority and names the same active paid lease on the Ed25519-only Gateway. The scenario leaves physical host enrollment, activation and selling to the lab owner.

## Result and cleanup

The executable returns one JSON line on standard output. Schema version 1 has `suite: "portal-fresh-renter-card"`, `environment: "test"`, `status`, `phase` and `cleanup`. Exit code 0 requires `status: "passed"` and `phase: "complete"`. All other outcomes exit 1. Phase identifies the incomplete step without reporting provider errors or personal data.

A pass includes `payment: "test_card_paid"`, `lease: "active"`, `admission: "ed25519_only_gateway"`, `model_output: "nonempty"` and the observed `gateway_revision`. The output omits the generated account, address, card fields, credentials, payment identifiers, model text and raw service responses.

Cleanup uses the scoped renter to withdraw an unpaid offer or complete an active lease, then requests self-service closure for the disposable native account. The scheduled TEST environment must serve the native User account-closure contract at `POST /api/v1/me/account-closure`, with the TEST authority and any required runtime controls configured by its owner. Portal requires the request to be accepted for its own subject. User owns subsequent profile deletion and financial record retention. Cleanup reports `lease: "finished"` and `account: "closure_accepted"` on pass. Either step can report `failed` or `not_started` on failure. Close the isolated browser context after cleanup. If TEST account closure or lease cleanup is unavailable, report the failed cleanup and resolve it with the owning service before the next scheduled attempt.
