# Releasing controlplane-portal

Each push to `main` uses the checked-in `VERSION` release line and allocates
its next patch tag. The same runtime is published to
`ghcr.io/hyperme-sh/controlplane-portal/runtime` and
`${ACR_NAME}.azurecr.io/controlplane-portal`. Each registry gets the immutable
`vX.Y.Z` tag, and the current main revision also updates `:latest` in both registries.

Infra's scheduled TEST reconciliation discovers new semver images and deploys
the resolved version.

The publisher creates Git and OCI tags for TEST. Production follows the existing
promotion workflow in Infra. Pull request validation builds and checks the runtime
without publishing.

See [Release compatibility](release-policy.md) for version and retry behavior.

## Azure registry configuration

Set `ACR_NAME` in the `portal-azure-release` GitHub environment
before publishing. Use the registry name alone, without `.azurecr.io` or an image
path. Publication stops if the name is missing or malformed.
