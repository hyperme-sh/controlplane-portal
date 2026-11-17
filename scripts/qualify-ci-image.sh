#!/usr/bin/env bash
set -euo pipefail
cd "${1:?Pass the distribution directory}"
target=${2:?Pass the job-owned candidate image name}

scratch=$(mktemp -d)
probe=
cleanup() {
  if [[ -n "$probe" ]]; then docker rm -v "$probe" >/dev/null; fi
  rm -rf "$scratch"
}
trap cleanup EXIT

docker build -f "$GITHUB_WORKSPACE/scripts/Dockerfile.qualified" --label "org.opencontainers.image.revision=$GITHUB_SHA" -t "$target" .
docker image save --output "$scratch/image.tar" "$target"
python3 "$GITHUB_WORKSPACE/scripts/audit-public.py" image --image "$scratch/image.tar" --report public-image-inventory.json
rm -f "$scratch/image.tar"

probe=$(docker create --network none "$target")
mkdir "$scratch/expected" "$scratch/actual"
tar -xzf controlplane-portal-standalone.tar.gz -C "$scratch/expected"
docker cp "$probe:/app/." "$scratch/actual"
diff -qr "$scratch/expected" "$scratch/actual"
docker run --rm --network none --entrypoint node "$target" --check server.js

image_id=$(docker image inspect "$target" --format '{{.Id}}')
cd "$GITHUB_WORKSPACE"
PORTAL_QUALIFICATION_IMAGE="$image_id" node scripts/check-runtime-config.mjs
