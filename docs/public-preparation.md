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

Supplemental records in `vendor/runtime-notices/manifest.json` bind exact npm
versions, resolved URLs, integrity values and installed file hashes to retained
upstream texts. Collection is offline and fails on drift. Source metadata is
retained separately from notices and cannot clear a missing-text finding.
The image audit checks both categories against the final layers.

For `@next/env@15.5.29`, the pinned Next.js source and decoded npm provenance
statement identify the release commit; the retained MIT text covers Next.js.
The bundled dotenv 16.3.1 and dotenv-expand 10.0.0 texts come from their
integrity-checked npm archives. The decoded statement is source mapping, not
an independent cryptographic verification of its signature.

For `@img/sharp-libvips-linux-x64@1.3.4`, retain the packager's component
table, exact build recipe/version list, libvips license, LGPLv3 and GPLv3 texts.
The packager's Apache license applies to its scripts, not to the native bundle.
This is not a complete corresponding-source delivery or source offer.
Component copyright texts, exact sources and applied patches, applicable
license conditions, and replacement/relinking arrangements remain unresolved
under Infra #993. The recipe records a moving URL for its notice download;
the retained table is an immutable source snapshot, not proof of the historical
download. No recorded build script is executed by notice collection.

For `client-only@0.0.1`, the published archive contains only package.json,
index.js and error.js. The pinned Next.js vendor copy matches those bytes but
also supplies no package license/copyright text. Those source records are
retained; both `notice-text-missing` and
`upstream-copyright-and-license-text-unavailable` remain explicit.
Next.js's root license is not assigned to this separately published package.
An authoritative upstream notice or an independently reviewed dependency
replacement is still needed before redistribution clearance.

The existing version-bound Next root license supplement in
`licenses/dependency-supplements.json` remains in use. Additional bundled
texts and source records extend that supplement. Outstanding upstream and
native clearance work is tracked in Portal #161 under Infra #993.

### Native build inputs retained under #161

The native package's source records also retain the packager entry point, npm
workspace builder, Linux x64 Dockerfile/toolchain/Meson/pkg-config files and
package metadata from commit `ebb95f8add54eee8bed840e3fb587e4cbec857d7`.
The recipe's immutable librsvg commit patch and libvips C++ ABI patch are retained
with their original URLs and byte hashes. These are inert source records, copied
into the standalone archive and image; none are executed during notice collection.

The recipe additionally downloads libultrahdr PR 383 from a mutable patch URL.
Its bytes at the original binary build are not established by the package or
recipe, so `mutable-libultrahdr-patch-build-input-unverified` remains explicit.
Current URL contents would not establish those historical bytes. Full component
sources, remaining copyrights/notices and replacement/relinking arrangements
remain unresolved. Retaining these build inputs is not a complete source offer.

### Native component legal texts

Nine original root legal/copyright/author files are retained for zlib-ng 2.3.3,
cgif 0.5.4, HarfBuzz 14.5.0, Highway 1.4.0 and libultrahdr 2.0.2. Their version
tags are those selected by the pinned packager recipe; the provenance index
records the resolved immutable source commits and each text's original path/hash.
The generated index is a source record; legal texts accompany standalone output.
Offline contracts bind these versions to the retained recipe version list and
verify copied bytes while preserving every unresolved obligation.

This is root-file coverage for five components, not complete native attribution.
Nested and inline copyrights, other components, corresponding source/patch
materials and replacement arrangements remain open under #161. Resolving tags
now does not prove their contents at the historical binary build. The mutable
libultrahdr patch and client-only grant remain unresolved. No binaries are rebuilt
and no publication or license clearance is asserted.

The next component slice retains 11 more original legal/author files from libffi
3.8.0, libexif 0.6.26, libheif 1.23.5, libimagequant 2.4.1, Expat 2.8.5 and FriBidi
1.0.17. Expat's project-root files live under `expat/` in its upstream repository.
The combined index now covers 20 root/project legal files across 11 recipe-selected
components, each tied to its version, resolved source commit and exact bytes.
Release-archive build identity, remaining components, nested/inline notices and
source/replacement obligations are still unverified; #161 remains open.

The next slice adds 10 original legal files from libarchive 3.8.9, Little CMS
2.19.1, mozjpeg commit `0826579`, libpng 1.6.58, FreeType 2.14.3 and proxy-libintl
0.5. FreeType's documented license files include both its FTL and GPL texts;
retention does not select a licensing option for a recipient. The index now
covers 30 root/project/documented legal files across 17 recipe-selected components.
The same version, immutable-commit and copied-byte contracts apply. Remaining
components, nested/inline material, historical build identity and complete
source/replacement obligations are still open under #161.

Eight more original legal/reference/author files are retained for GLib 2.90.0, libxml2
2.15.4, libwebp 1.6.0, Pango 1.58.2 and librsvg 2.63.2. The index now covers
38 root/project/documented legal files across 22 recipe-selected components,
with immutable source commits, version-list matching and copied-byte checks.
These tag-resolved source texts do not establish historical release-archive
identity or complete nested/inline, source or replacement obligations. Remaining
components and client-only's missing grant stay open in #161.

GLib’s upstream `COPYING` is a link reference to `LICENSES/LGPL-2.1-or-later.txt`.
Both the original reference bytes and its actual target text at the same commit
are retained and registered; the offline contract refuses a missing target.

### Full recipe component root-text inventory

The component index now includes all 28 version entries from the pinned recipe,
with 51 original legal/reference/author files. The final five previously uncovered
components (AOM, Cairo, Pixman, Fontconfig and libtiff) use the exact recipe archive
URLs; their downloaded archive sizes/SHA-256 values and original member names are
recorded. The already-retained libvips root license is now included in the same
index and tied to its resolved immutable source commit.

This completes only the recipe-component root-text inventory. These archive hashes
identify the bytes inspected now, not the original binary builder's downloads.
Nested/inline notices, build-time mutable inputs, corresponding source and
replacement arrangements still require review. Full component coverage does not
clear #161 or client-only's unavailable grant. No source archive is bundled or
published; only legal files and their provenance accompany standalone output.

### Nested native archive legal texts

Fifteen named nested legal files from the hash-recorded AOM, Cairo and libtiff
source archives are retained with their original archive member paths. This
includes third-party and auxiliary/test material; retention does not assert that
any such component was included in the shipped native library. The inventory
now has 66 files across the same 28 recipe components. Inline copyrights, actual
build inclusion, historical archive identity and source/replacement obligations
remain unresolved. No upstream source archive or executable is bundled.

## Operator-managed installation

Build with the repository Dockerfile and its checked-in npm lockfile. Configure
`AUTH_SECRET`, `AUTH_KEYCLOAK_ISSUER`, `AUTH_KEYCLOAK_ID`,
`NEXT_PUBLIC_CPEDGE_URL` and the operator's public Gateway origin in
`NEXT_PUBLIC_HYPERMESH_GATEWAY_URL`. Use `NEXT_PUBLIC_PORTAL_INSTALL_MODE=internal`
to run the console with the public owner services and Plane's quota ledger.
Point `PORTAL_INTERNAL_PLANE_URL` at the operator-controlled HTTPS origin for Plane Core.
Portal reads authorized organization quota there. Plane provisions quotas through
its operator API. The hosted accounting bridge,
Payment endpoints, Connect setup and contact verification are outside this mode.
Keep `PORTAL_ACCOUNTING_ENABLED` and hosted provider settings unset.

## Visibility audit

Run **Portal visibility audit** on the private repository's default branch.
Review its reachable branch and tag history report and all retained GHCR
records, including untagged manifests, runtime layers and attached attestations.
The scan checks known credential shapes, sensitive paths, application payloads
and registry metadata. GitHub-managed refs and release attachments require
separate owner inspection. Review any gaps or findings before changing
visibility. Review the inventory again if retained records change.

The workflow has read-only permissions. The organization owner chooses the
public source ref and retained image scope, changes visibility, and verifies
that the selected version tag pulls with an empty registry credential store.
