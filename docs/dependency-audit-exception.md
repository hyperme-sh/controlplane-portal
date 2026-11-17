# Temporary development dependency audit exception

The owner approved the exact GHSA-fc5q-39xc-vjpf picomatch finding on
2026-11-17 until **2026-11-24 00:00 UTC**. This accepts the development/CI
regular-expression denial-of-service risk temporarily; it is not a patch.
Portal #192 tracks replacing affected dependencies with a verified fixed release
and removing the exception.

CI still executes npm audit. The wrapper permits only that exact high advisory
(source 1247710, picomatch <=4.0.7) and its exclusively affected dependency
paths, provided every affected package-lock node is explicitly development-only.
Production occurrences, other high or critical advisories, critical package
severity, missing nodes, malformed reports, audit process errors and expiry
fail. Lower-severity findings retain the existing high-threshold policy.

Activation uses the explicit workflow argument
`--allow-dev-picomatch-until-2026-11-24`; there is no environment override or
continue-on-error. Both workflows keep audit before publication. CI prints a
fixed summary identifying any exception used. No runtime package version or
activation setting changes.
