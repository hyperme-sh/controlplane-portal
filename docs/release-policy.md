# Release compatibility

Portal maintainers change the major or minor in `VERSION` when they authorize
a new release line. The publishing workflow allocates patches from existing
Git tags on that line and builds the Portal footer with the allocated version.
The Portal package versions and dependency locks remain governed by the
repository version policy. PR and main validation compare the built Portal routes
with the latest published ancestor on the same major line when one exists.

The publisher serializes main pushes. A retry for a commit reuses its Git tag
and any existing matching registry image. Both registries must return identical
manifest bytes. A superseded run can publish its immutable version while the
current main revision controls the moving aliases.

See [Releasing](releasing.md) for deployment and notification behavior.
