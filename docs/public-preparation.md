# Portal public preparation

Portal #111 prepares this repository and its existing service container after
accounting adoption in #93/#115. Publication remains Infra #993. The repository
stays private, package versions stay unchanged, and no tag, public image or
production promotion is authorized by these checks.

## Source boundary

The operator registry contains implemented Hypermesh plugins only. Unrelated
network placeholders are removed. Certification UI continues to use human labels;
existing `path-b-ui.test.tsx` assertions reject internal plan names in rendered
copy. Historical API field/path identifiers remain compatible with their owners.
The generated API projection and its checksum remain intact. Deployment-specific
export metadata is removed from `contracts/owner-inputs.json`; source extension
references remain for reproducibility. Historical UI attribution in the account
closure contract is retained as attribution, not an instruction to use a retired
monorepo. Callback refusal tests use a neutral invalid external origin.

Accounting is an HTTP consumer. Quota, checkout and payment decisions remain in
their service owners. `@stripe/connect-js` is the public browser onboarding SDK,
not a hosted billing implementation or server-side Stripe secret. Removing it
would break the existing onboarding surface. The scanner rejects server Stripe
SDK installation, known private server module paths and credential material.

## Dependencies and legal decisions

The audit records every locked npm package's version, integrity, registry origin
and declared license. All resolved package URLs must be credential-free HTTPS
URLs on the public npm registry. An unknown/private source fails the check; it
must be declared and resolved before changing credential access. No private CI
credential is removed by this change. Runtime peers remain private services whose
API contracts are consumed through configured URLs, not bundled implementations.

Root LICENSE and NOTICE now record the Apache-2.0 owner terms authorized by
Infra #993. The standalone archive and both image paths retain these files.
The vendored SDK helper is byte-identical to the public SDK revision recorded
in `public/third-party/sdk-auth/provenance.json`, alongside its upstream Apache
license. Source and image audits enforce the retained bytes. Dependency-wide,
source-history and retained-image clearance remain separate publication gates.
The copied shadcn stylesheet retains its original MIT license and byte hashes in
`public/third-party/shadcn`; the audit verifies both source files and their hashes.
Transitive package license declarations are an inventory, not a legal decision.
The base image's operating-system notices remain in its own distribution.

## Checks and CI

`python3 scripts/audit-public.py source` scans tracked source and new nonignored
files, verifies the dependency inventory, checks vendor notices and prints a
bounded report. It flags private keys, recognizable service tokens, secret env
files, private deployment metadata and known private server module paths without
printing matched bytes. Publication remains blocked even when preparation passes.

The existing image qualification helper saves the candidate image and scans
application paths in **every** layer, its image configuration and the nested
qualified distribution. A later deletion cannot hide a forbidden file from an
earlier layer. Archive paths and links must stay inside their application root;
no archive is extracted by the scanner. The image must retain the shadcn notice
and its stylesheet; missing application payload fails. OS/base paths are outside
this application scan. Dependency notices stay in installed packages.

PR/main CI runs scanner unit tests, source checks and the static image scan along
with existing Portal checks. Unit fixtures exercise malformed archives, leaked
credentials, dependency sources, deleted-layer content and missing notices.
This change does not add a browser scenario: existing `portal-browser` and
`portal-accounting-browser` registrations in Infra #921/#922 cover the unchanged
service interactions. No new fixture or registration is required. Full runs stay
in the scheduled batch; they are not manually dispatched for preparation.


## Retained npm dependency notices

`dependency-notices.mjs` inventories the lockfile package directories actually
retained by Next standalone, verifies their installed version, and copies their
license/notice/copyright texts into `THIRD_PARTY_NOTICES` before packaging.
Nested bundled notices are included, while separately installed nested packages
get their own inventory rows. File hashes and original package-relative paths
are retained. No dependency code or package scripts are executed by collection.
The same collector runs in the direct Docker build.

Missing text and undeclared licenses remain explicit unresolved entries.
Collection does not establish license compatibility, source-offer obligations,
history/image clearance or publication authority. OS/base-image notices remain
at their system locations. Dependency versions and registry access are unchanged.


### Version-bound upstream supplements

`licenses/dependency-supplements.json` binds @next/env 15.5.29 to its exact
lockfile tarball integrity, installed file hashes and the upstream Next v15.5.29
commit. The upstream MIT text is retained verbatim. The collector refuses changed
package bytes, lock origins, versions or legal text; a supplement is never chosen
only by a package name or an SPDX declaration.

Portal #156 remains open for client-only 0.0.1 (the published package lacks both
a license text and an exact source revision) and the native sharp/libvips bundle.
The installed native README lists many bundled licenses and versions.json lists
component versions. Its npm gitHead is ebb95f8add54eee8bed840e3fb587e4cbec857d7 in
lovell/sharp-libvips, but that repository's Apache license covers build tooling,
not all bundled binary components. The pinned build script statically links
libvips into libvips-cpp and fetches THIRD-PARTY-NOTICES.md from a moving main URL.
Do not treat the build-tool license, a version list, or that moving notice link
as complete binary clearance. Exact component source/build inputs, patches,
license/copyright texts and recipient replacement requirements remain to review.
No source archive or publication is authorized by this supplement.
