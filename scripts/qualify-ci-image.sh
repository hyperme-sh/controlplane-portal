#!/usr/bin/env bash
set -euo pipefail
cd "${1:?Pass the qualified distribution directory}"
target=${2:?Pass the job-owned candidate image name}
python3 -m zipfile -c tested-dist.zip controlplane-portal-standalone.tar.gz
docker build -f "$GITHUB_WORKSPACE/scripts/Dockerfile.qualified" --label "org.opencontainers.image.revision=$GITHUB_SHA" -t "$target" .
probe=$(docker create --network none "$target")
roundtrip=$(mktemp)
trap 'docker rm -v "$probe" >/dev/null; rm -f "$roundtrip"' EXIT
docker cp "$probe:/qualified/tested-dist.zip" "$roundtrip"
cmp tested-dist.zip "$roundtrip"
docker run --rm --network none --entrypoint node "$target" --check server.js
