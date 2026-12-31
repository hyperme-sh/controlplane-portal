# Releasing controlplane-portal

Each push to `main` uses the checked-in `VERSION` release line and allocates
its next patch tag. The same runtime is published to
`ghcr.io/hyperme-sh/controlplane-portal/runtime` and
`${ACR_NAME}.azurecr.io/controlplane-portal`. Each registry gets the immutable
`vX.Y.Z` tag, and the current main revision also updates `:latest` in both registries.

Infra's scheduled TEST reconciliation discovers new semver images and deploys
the resolved version.

The publisher creates Git and OCI tags for TEST. Production uses the Worker workflow below. Pull request validation builds and checks the runtime
without publishing.

See [Release compatibility](release-policy.md) for version and retry behavior.

## Azure registry configuration

Set `ACR_NAME` in the `portal-azure-release` GitHub environment
before publishing. Use the registry name alone, without `.azurecr.io` or an image
path. Publication stops if the name is missing or malformed.

## Production Worker

Dispatch **Deploy production Portal Worker** from main with the authorized
`version` (vX.Y.Z). The tag must point to a commit on main. The package job
builds the tagged revision and uploads only bundled code and assets. A fresh
runner uses main's locked Wrangler and configuration to deploy that artifact
without rebundling. The `workers-production` environment supplies Cloudflare
credentials, `PORTAL_WORKER_VARS` and `PORTAL_AUTH`. The last becomes the
private `portal_auth` binding through a temporary secrets file.
`PORTAL_WORKER_VARS` must be a JSON object containing a nonblank
`AUTH_URL` string. If the setting is missing or invalid, publication stops
before Wrangler runs and reports the setting name without printing its value.

The public health check requires `status: ok` and the tagged commit in
`revision`. The Worker has no workers.dev or preview URL. On first upload
the check will fail until Infra attaches the portal route. Confirm the
upload step succeeded, have Infra apply the authorized site-workers route,
then rerun the deploy job for the same version to verify the public revision.
For rollback, dispatch the previous authorized working version.
