#!/usr/bin/env bash
set -euo pipefail

repository=ghcr.io/hyperme-sh/controlplane-portal/runtime
audit_dir=$(mktemp -d "${RUNNER_TEMP:?}/portal-retained.XXXXXX")
trap 'rm -rf -- "$audit_dir"' EXIT
export DOCKER_CONFIG="$audit_dir/docker"
mkdir "$DOCKER_CONFIG"
printf '%s' "${GH_TOKEN:?}" | docker login ghcr.io -u "${GITHUB_ACTOR:?}" --password-stdin

package='orgs/hyperme-sh/packages/container/controlplane-portal%2Fruntime/versions?per_page=100'
gh api --paginate "$package" | jq -ecs '[.[][] | .name] | sort | unique' > "$audit_dir/inventory.json"
token=$(printf 'user = "%s:%s"\n' "$GITHUB_ACTOR" "$GH_TOKEN" |
  curl --config - --fail --silent --show-error \
  'https://ghcr.io/token?service=ghcr.io&scope=repository:hyperme-sh/controlplane-portal/runtime:pull' | jq -er '.token')
echo "::add-mask::$token"

audit_attestation() {
  local blob
  jq -er '.config.digest, .layers[].digest' "$audit_dir/manifest.json" > "$audit_dir/blobs" || return 1
  while read -r blob; do
    [[ "$blob" =~ ^sha256:[a-f0-9]{64}$ ]] || return 1
    printf 'oauth2-bearer = "%s"\n' "$token" |
      curl --config - --fail --silent --show-error --location --proto-redir '=https' --max-filesize 268435456 \
      "https://ghcr.io/v2/hyperme-sh/controlplane-portal/runtime/blobs/$blob" \
      -o "$audit_dir/attestation/${blob#sha256:}" || return 1
    printf '%s  %s\n' "${blob#sha256:}" "$audit_dir/attestation/${blob#sha256:}" |
      sha256sum --check --status || return 1
  done < "$audit_dir/blobs"
  python3 scripts/audit-public.py registry-metadata --image "$audit_dir/attestation"
}

failed=0
read -r -a versions <<< "${RETAINED:?}"
for digest in "${versions[@]}"; do
  [[ "$digest" =~ ^sha256:[a-f0-9]{64}$ ]]
  ref="$repository@$digest"
  printf 'Inspecting retained manifest %s\n' "$digest"
  if ! docker buildx imagetools inspect --raw "$ref" > "$audit_dir/manifest.json"; then
    echo "Manifest unavailable: $digest" >> "$GITHUB_STEP_SUMMARY"
    failed=1
    continue
  fi
  if ! python3 scripts/audit-public.py registry-metadata --image "$audit_dir/manifest.json"; then
    echo "Manifest metadata requires owner inspection: $digest" >> "$GITHUB_STEP_SUMMARY"
    failed=1
    continue
  fi
  # Index descriptors must all belong to the same audited registry inventory.
  if jq -e 'has("manifests")' "$audit_dir/manifest.json" >/dev/null; then
    if ! jq -e --slurpfile inventory "$audit_dir/inventory.json" \
        '.manifests | length > 0 and all(.[]; .digest as $d | $inventory[0] | index($d) != null)' \
        "$audit_dir/manifest.json" >/dev/null; then
      echo "Index references content outside the retained inventory: $digest" >> "$GITHUB_STEP_SUMMARY"
      failed=1
    fi
    continue
  fi
  if jq -e '[.layers[].mediaType] | length > 0 and all(.[]; . == "application/vnd.in-toto+json")' "$audit_dir/manifest.json" >/dev/null; then
    mkdir "$audit_dir/attestation"
    if ! audit_attestation; then
      echo "Attestation requires owner inspection: $digest" >> "$GITHUB_STEP_SUMMARY"
      failed=1
    fi
    rm -rf -- "$audit_dir/attestation"
    continue
  fi
  if ! skopeo copy --authfile "$DOCKER_CONFIG/config.json" \
       "docker://$ref" "docker-archive:$audit_dir/runtime.tar" >/dev/null ||
     ! python3 scripts/audit-public.py retained-image --image "$audit_dir/runtime.tar"; then
    echo "Runtime requires owner inspection: $digest" >> "$GITHUB_STEP_SUMMARY"
    failed=1
  fi
  rm -f -- "$audit_dir/runtime.tar"
done
exit "$failed"
