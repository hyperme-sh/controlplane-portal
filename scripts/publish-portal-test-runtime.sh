#!/usr/bin/env bash
set -euo pipefail

if [[ ${GITHUB_EVENT_NAME:-} != push ||
      ${GITHUB_REPOSITORY:-} != hyperme-sh/controlplane-portal ||
      ${GITHUB_REF:-} != refs/heads/main ||
      $(git rev-parse HEAD) != "${GITHUB_SHA:-}" ]]; then
  echo 'Portal TEST images can only be published by a push to main.' >&2
  exit 1
fi

: "${GH_TOKEN:?}" "${AZURE_CLIENT_ID:?}" "${AZURE_TENANT_ID:?}"
# The checkout leaves credentials unset. Apply the GitHub helper only to this read.
refs=$(GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=credential.helper \
  GIT_CONFIG_VALUE_0='!gh auth git-credential' git ls-remote --tags origin)
plan=$(python3 scripts/portal-test-version.py "$GITHUB_SHA" <<<"$refs")
read -r tag ref_action previous_revision <<<"$plan"

if [[ "$ref_action" == create && "$previous_revision" != - ]]; then
  main_sha=$(gh api "repos/$GITHUB_REPOSITORY/commits/main" --jq .sha)
  if [[ "$main_sha" != "$GITHUB_SHA" ]]; then
    ordering=$(gh api --method GET \
      "repos/$GITHUB_REPOSITORY/compare/$previous_revision...$GITHUB_SHA" \
      -f per_page=1 --jq .status)
    if [[ "$ordering" != ahead ]]; then
      echo "Skipping $GITHUB_SHA because the version line already advanced to $previous_revision."
      exit 0
    fi
  fi
fi

ghcr=ghcr.io/hyperme-sh/controlplane-portal/runtime
acr_server=acrfybercg47.azurecr.io
acr="$acr_server/controlplane-portal"
local_image="portal-test:${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
scratch=$(mktemp -d "${RUNNER_TEMP:?}/portal-test-publish.XXXXXX")
cleanup() {
  docker image rm "$local_image" >/dev/null 2>&1 || true
  rm -rf -- "$scratch"
}
trap cleanup EXIT

export DOCKER_CONFIG="$scratch/docker" AZURE_CONFIG_DIR="$scratch/azure"
mkdir -p "$DOCKER_CONFIG" "$AZURE_CONFIG_DIR"
authfile="$DOCKER_CONFIG/config.json"
snapshot="$scratch/image"

printf '%s' "$GH_TOKEN" |
  skopeo login --authfile "$authfile" ghcr.io --username "$GITHUB_ACTOR" --password-stdin

oidc_token=$(curl --disable -fsS --max-time 30 \
  --header "Authorization: Bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \
  "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=api%3A%2F%2FAzureADTokenExchange" | jq -er '.value')
printf '::add-mask::%s\n' "$oidc_token"
az login --service-principal --username "$AZURE_CLIENT_ID" --tenant "$AZURE_TENANT_ID" \
  --federated-token "$oidc_token" --allow-no-subscriptions --output none
unset oidc_token

az account get-access-token --resource https://containerregistry.azure.net --query accessToken -o tsv |
  tr -d '\r\n' | curl --disable -fsS --max-time 30 "https://$acr_server/oauth2/exchange" \
    --data 'grant_type=access_token' --data-urlencode "tenant=$AZURE_TENANT_ID" \
    --data-urlencode "service=$acr_server" --data-urlencode 'access_token@-' |
  jq -jer '.refresh_token' |
  skopeo login --authfile "$authfile" "$acr_server" --username 00000000-0000-0000-0000-000000000000 --password-stdin

# Return an empty result only for a missing image. Auth and network errors stop publication.
manifest_digest() {
  local ref=$1
  if skopeo inspect --authfile "$authfile" --raw "docker://$ref" \
      >"$scratch/manifest" 2>"$scratch/lookup.err"; then
    sha256sum "$scratch/manifest" | awk '{print "sha256:" $1}'
  elif ! grep -Eiq ': (manifest unknown|name unknown)(:|"[[:space:]]*$|$)' "$scratch/lookup.err"; then
    cat "$scratch/lookup.err" >&2
    return 1
  fi
}

ghcr_digest=$(manifest_digest "$ghcr:$tag")
acr_digest=$(manifest_digest "$acr:$tag")
if [[ -n "$ghcr_digest" && -n "$acr_digest" && "$ghcr_digest" != "$acr_digest" ]]; then
  echo "The existing registry copies disagree for $tag." >&2
  exit 1
fi

existing_image=
if [[ -n "$ghcr_digest" ]]; then
  existing_image="$ghcr:$tag"
elif [[ -n "$acr_digest" ]]; then
  existing_image="$acr:$tag"
fi

if [[ -n "$existing_image" ]]; then
  skopeo copy --authfile "$authfile" --all --preserve-digests \
    "docker://$existing_image" "dir:$snapshot"
else
  docker build --platform linux/amd64 \
    --build-arg "GIT_SHA=$GITHUB_SHA" --build-arg "PORTAL_IMAGE_VERSION=${tag#v}" \
    --label "org.opencontainers.image.revision=$GITHUB_SHA" \
    --label "org.opencontainers.image.version=${tag#v}" \
    -t "$local_image" .
  skopeo copy "docker-daemon:$local_image" "dir:$snapshot"
fi

skopeo --override-os linux --override-arch amd64 inspect --config "dir:$snapshot" |
  jq -e --arg sha "$GITHUB_SHA" --arg version "${tag#v}" '
    .config.Labels | .["org.opencontainers.image.revision"] == $sha
      and .["org.opencontainers.image.version"] == $version
  ' >/dev/null
digest=$(sha256sum "$snapshot/manifest.json" | awk '{print "sha256:" $1}')

# Create only, so a competing writer cannot replace a Git tag.
if [[ "$ref_action" == create ]]; then
  gh api --method POST "repos/$GITHUB_REPOSITORY/git/refs" \
    -f "ref=refs/tags/$tag" -f "sha=$GITHUB_SHA" >/dev/null
fi

copy_snapshot() {
  skopeo copy --authfile "$authfile" --all --preserve-digests \
    "dir:$snapshot" "docker://$1"
}
verify_copy() {
  local actual
  actual=$(manifest_digest "$1")
  if [[ "$actual" != "$digest" ]]; then
    echo "$1 resolves to '$actual', expected '$digest'." >&2
    return 1
  fi
}

if [[ -z "$acr_digest" ]]; then copy_snapshot "$acr:$tag"; fi
verify_copy "$acr:$tag"
if [[ -z "$ghcr_digest" ]]; then copy_snapshot "$ghcr:$tag"; fi
verify_copy "$ghcr:$tag"

# A delayed run or retry must not move aliases back to an older commit.
main_sha=$(gh api "repos/$GITHUB_REPOSITORY/commits/main" --jq .sha)
if [[ "$main_sha" == "$GITHUB_SHA" ]]; then
  for ref in "$acr:latest" "$ghcr:latest" "$ghcr:test"; do
    copy_snapshot "$ref"
    verify_copy "$ref"
  done
fi

printf 'Published Portal TEST %s at %s from %s\n' "$tag" "$digest" "$GITHUB_SHA" >> "$GITHUB_STEP_SUMMARY"
printf 'version=%s\n' "$tag" >> "$GITHUB_OUTPUT"
