#!/usr/bin/env bash
set -euo pipefail
stage=$1
wrangler="$PWD/node_modules/.bin/wrangler"
umask 077
private=$(mktemp -d "$RUNNER_TEMP/portal-bindings.XXXXXXXX")
trap 'rm -f "$private/secrets.json"; rmdir "$private"' EXIT

# The public bindings come from Infra. Preserve the Worker runtime selector.
: "${PORTAL_WORKER_VARS:?Missing Portal runtime settings}"
jq -e '
  (try (env.PORTAL_WORKER_VARS | fromjson) catch null) as $public |
  if ($public | type) != "object" then
    error("PORTAL_WORKER_VARS must be a JSON object")
  elif ($public.AUTH_URL | type) != "string" then
    error("PORTAL_WORKER_VARS must contain a string AUTH_URL")
  elif ($public.AUTH_URL | test("\\S") | not) then
    error("PORTAL_WORKER_VARS must contain a nonblank AUTH_URL")
  else
    .vars = ($public + .vars)
  end
' wrangler.jsonc > "$stage/wrangler.jsonc"
cd "$stage"
args=(deploy .open-next/worker.js --no-bundle --config wrangler.jsonc)
if [[ ${2:-} == --dry-run ]]; then
  "$wrangler" "${args[@]}" --dry-run
else
  : "${PORTAL_AUTH:?Missing Portal signing binding}"
  jq -n '{portal_auth: env.PORTAL_AUTH}' > "$private/secrets.json"
  unset PORTAL_AUTH
  "$wrangler" "${args[@]}" --secrets-file "$private/secrets.json"
fi
