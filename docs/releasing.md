# Releasing controlplane-portal

Each push to `main` uses the checked-in `VERSION` release line and allocates
its next patch tag. The same runtime is published to
`ghcr.io/hyperme-sh/controlplane-portal/runtime` and
`acrfybercg47.azurecr.io/controlplane-portal`. Each registry gets the immutable
`vX.Y.Z` tag, and the current main revision also updates `:latest`. GHCR
publishes `:test` for the Infra Portal crash fixture.

Infra's scheduled TEST reconciliation discovers new semver images and deploys
the resolved version.

The publisher creates Git and OCI tags for TEST. Production follows the existing
promotion workflow in Infra. Pull request validation builds and checks the runtime
without publishing.

See [Release compatibility](release-policy.md) for version and retry behavior.
