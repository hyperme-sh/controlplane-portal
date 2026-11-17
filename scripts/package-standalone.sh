#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${RELEASE_ARTIFACT_DIR:?Set RELEASE_ARTIFACT_DIR to retain the qualified archive}"
mkdir -p "$RELEASE_ARTIFACT_DIR"
node scripts/dependency-notices.mjs . .next/standalone
cp LICENSE NOTICE .next/standalone/
mkdir -p .next/standalone/public
cp -a public/. .next/standalone/public/
mkdir -p .next/standalone/.next/static
cp -a .next/static/. .next/standalone/.next/static/
archive="$RELEASE_ARTIFACT_DIR/controlplane-portal-standalone.tar.gz"
tar -czf "$archive" -C .next/standalone .
# Exercise the actual archive that publication will retain, not the build tree.
qualified_dir=$(mktemp -d)
trap 'rm -rf "$qualified_dir"' EXIT
tar -xzf "$archive" -C "$qualified_dir"
node scripts/check-runtime-config.mjs "$qualified_dir"
