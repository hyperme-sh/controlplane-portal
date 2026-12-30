#!/usr/bin/env bash
set -euo pipefail
stage=$1
wrangler="$PWD/node_modules/.bin/wrangler"
umask 077
private=$(mktemp -d "$RUNNER_TEMP/portal-bindings.XXXXXXXX")
trap 'rm -f "$private/secrets.json"; rmdir "$private"' EXIT

# The public bindings come from Infra. Preserve the Worker runtime selector.
jq -e '
  (env.PORTAL_WORKER_VARS | fromjson) as $public |
  if ($public | type) != "object" or ($public.AUTH_URL | type) != "string" then
    error("Missing Portal runtime settings")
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
