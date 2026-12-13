#!/usr/bin/env bash
set -euo pipefail

candidate=${1:?Pass the job-owned Portal candidate image}
repository=ghcr.io/hyperme-sh/controlplane-portal/runtime
scratch=$(mktemp -d "${RUNNER_TEMP:?}/portal-patch-routes.XXXXXX")
baseline_image="portal-route-baseline:${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
baseline_container=
candidate_container=
cleanup() {
  if [[ -n "$baseline_container" ]]; then docker rm -v "$baseline_container" >/dev/null || true; fi
  if [[ -n "$candidate_container" ]]; then docker rm -v "$candidate_container" >/dev/null || true; fi
  docker image rm "$baseline_image" >/dev/null 2>&1 || true
  rm -rf -- "$scratch"
}
trap cleanup EXIT

# This check reads the public Portal image without publishing credentials.
export DOCKER_CONFIG="$scratch"
line=$(cat VERSION)
tags=$(skopeo list-tags "docker://$repository" |
  jq -r --arg major "${line%%.*}" '
    .Tags[] | select(test("^v" + $major + "\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)$"))
  ' | sort -Vr)
baseline=
while IFS= read -r tag; do
  [[ -n "$tag" ]] || continue
  revision=$(skopeo --override-os linux --override-arch amd64 inspect --config \
    "docker://$repository:$tag" | jq -r '.config.Labels["org.opencontainers.image.revision"] // empty')
  if [[ "$revision" =~ ^[a-f0-9]{40}$ && "$revision" != "$GITHUB_SHA" ]] &&
      git cat-file -e "${revision}^{commit}" 2>/dev/null &&
      git merge-base --is-ancestor "$revision" "$GITHUB_SHA"; then
    baseline=$tag
    break
  fi
done <<<"$tags"

if [[ -z "$baseline" ]]; then
  echo "No published route baseline from a preceding Portal major ${line%%.*} revision."
  exit 0
fi

echo "Comparing Portal routes with $baseline."
skopeo --override-os linux --override-arch amd64 copy \
  "docker://$repository:$baseline" "docker-daemon:$baseline_image"
baseline_container=$(docker create --pull never --network none "$baseline_image")
candidate_container=$(docker create --pull never --network none "$candidate")
manifest=/app/.next/server/app-paths-manifest.json
docker cp "$baseline_container:$manifest" "$scratch/baseline.json"
docker cp "$candidate_container:$manifest" "$scratch/candidate.json"
python3 scripts/check-portal-patch-routes.py "$scratch/baseline.json" "$scratch/candidate.json"
