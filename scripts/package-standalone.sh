#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${RELEASE_ARTIFACT_DIR:?Set RELEASE_ARTIFACT_DIR to retain the distribution archive}"
mkdir -p "$RELEASE_ARTIFACT_DIR"

scratch=$(mktemp -d)
image="portal-package:$(basename "$scratch" | tr '[:upper:]' '[:lower:]')"
probe=
cleanup() {
  if [[ -n "$probe" ]]; then docker rm -v "$probe" >/dev/null; fi
  docker image rm "$image" >/dev/null 2>&1 || true
  rm -rf "$scratch"
}
trap cleanup EXIT

revision=${GITHUB_SHA:-$(git rev-parse HEAD)}
docker build --build-arg "GIT_SHA=$revision" --target runner -t "$image" .
probe=$(docker create --network none "$image")
mkdir "$scratch/app"
docker cp "$probe:/app/." "$scratch/app"
tar -czf "$RELEASE_ARTIFACT_DIR/controlplane-portal-standalone.tar.gz" -C "$scratch/app" .
