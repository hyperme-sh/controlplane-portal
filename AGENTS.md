# Agent instructions for controlplane-portal

Standing engineering, deployment, tagging, channel promotion, CI boundaries, work-item claims, and R56 AI workflow rules are defined in [FyberLabs/infra `AGENTS.md`](https://github.com/FyberLabs/infra/blob/main/AGENTS.md). Public product design, architecture, and the feature roadmap live in [hyperme-sh/docs](https://github.com/hyperme-sh/docs). Follow those sources; do not duplicate their rules here.

## Local development

- Node **24.15.0** (see `.node-version`). Install dependencies with `npm ci`.
- `npm run typecheck` — verify owner contract inputs and TypeScript.
- `npm run lint` — ESLint.
- `npm test` — Vitest unit tests (`--maxWorkers=2`).
- `npm run dev` — Next.js development server.
- `npm run build` then `node scripts/check-runtime-config.mjs` — validate the standalone artifact’s runtime URL embedding (install Chromium with `npx playwright install chromium` first).
- `npm run test:e2e` — Playwright browser smoke with the local auth stub (see `README.md` for env vars).
- `npm run test:dev-tools` and `npm run test:owner-contracts` — script/contract checks also run in CI preparation.
- `npm run generate:api-types` — regenerate types from `contracts/openapi-v1.json` and `contracts/legacy-monolith-openapi.json` after contract changes.

## Secrets and configuration

Server signing and integration secrets mount at `/run/secrets/` (`portal_auth`, optional `portal_keycloak`, `portal_support`, `portal_device_transfer`). For local work, `PORTAL_SECRETS_DIR` can point at a private directory with the same filenames. Copy `.env.example` to `.env.local` for service endpoints; `AUTH_*` stays server-only.

## Architecture notes (this repository)

- Next.js application with tenant-scoped dashboards and Keycloak sign-in via Auth.js.
- Committed OpenAPI snapshots and generated types under `src/lib/schema/`; owner export reconciliation uses `scripts/reconcile-owner-contracts.mjs`.
- Standalone production image: root `Dockerfile` (Node 24). `Dockerfile.standalone` wraps a pre-qualified distribution for promotion-style builds.
- Main-branch CI publishes an immutable semver runtime image and updates `:latest` on GHCR and ACR (`docs/releasing.md`). Infra owns TEST deployment and reconciliation.

## Publication contract tests

Publisher behavior is covered by `scripts/test_portal_test_publication.py` (run in preparation CI):

```bash
python3 -m unittest discover -s scripts -p test_portal_test_publication.py -v
```