# Deploy the qualified standalone archive

`Dockerfile.standalone` wraps the exact Linux Node 24 archive retained by Portal
validation. It does not rebuild the application or change runtime URL settings.
Debian/glibc matches the archive's runner platform; Alpine/musl is not compatible
with all of its native dependencies. The build stage in the root Dockerfile is
for source builds and is not used to promote a tested archive.

Download `controlplane-portal-standalone.tar.gz` and `release-manifest.json` from
an exact `test-<revision>` release. Verify the repository, revision, successful
main push run and archive SHA-256 against the manifest before extraction. Run
`scripts/check-runtime-config.mjs` against the extracted archive with Node 24.
Build with the extracted archive as context and this file as the Dockerfile:

```sh
docker build --file deploy/Dockerfile.standalone --tag "$IMAGE" "$EXTRACTED_ARCHIVE"
```

Record the source release, archive checksum, validation run and registry digest
in infra deployment evidence. Publish to the existing ACR and select the immutable
digest using the existing serialized deployment lane. Keep runtime `AUTH_*` and
public URL settings on the App Service. Do not embed deployment credentials in
the archive or image. Check the real portal login, native host approval handoff
and terminal URL fallback separately; an image build does not prove owner
acceptance. No human GitHub approval gate is required.
