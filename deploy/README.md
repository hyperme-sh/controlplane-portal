# Deploy Portal

## TEST container

Portal CI builds and validates the standalone application, wraps those exact
bytes in the runtime container, and scans its application files before the
existing main-only publication step. It records the source revision and digest
for verification. It does not require an earlier release.

TEST deployment resolves the published semver tag Infra selects from this
repository's registry images (`:latest` tracks current main). Production uses the separate Worker workflow below.

`Dockerfile.standalone` can wrap an already qualified Linux Node 26 distribution.
Its Alpine base matches the musl platform of the qualified distribution. The root Dockerfile builds
from source and is not used to promote an existing qualified distribution.
Runtime `AUTH_*` and public URL settings belong in the deployment configuration,
never in the container or source. Shared acceptance belongs to the scheduled
Infra adapter. No human GitHub approval requirement is introduced.

## Production Worker

[Deploy production Portal Worker](../.github/workflows/deploy-production-workers.yml)
builds a credential-free OpenNext bundle from the authorized version on main.
The deploy job applies Infra's public settings and private signing binding on
a separate runner. It leaves DNS and routes with Infra. See the
[release and rollback steps](../docs/releasing.md#production-worker).
