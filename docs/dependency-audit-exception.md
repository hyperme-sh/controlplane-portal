# Retired development dependency audit exception

On 2026-11-17, the owner approved a temporary exception through
**2026-11-24 00:00 UTC** for [GHSA-fc5q-39xc-vjpf][advisory] and its affected
dependency paths when every affected lockfile entry was development-only.
GitHub withdrew the advisory, and Portal [#192][issue] removed the expired
exception.

Both workflows run `npm audit` through the same gate. High and critical
findings, malformed reports, and audit errors fail the gate. The audit remains
mandatory before runtime publication.

[advisory]: https://github.com/advisories/GHSA-fc5q-39xc-vjpf
[issue]: https://github.com/hyperme-sh/controlplane-portal/issues/192
