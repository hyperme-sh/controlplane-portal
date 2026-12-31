import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("Worker build uses runtime bindings and leaves routing to infrastructure", () => {
  const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
  assert.equal(config.name, "hypermesh-portal");
  assert.equal(config.main, ".open-next/worker.js");
  assert.deepEqual(config.assets, { directory: ".open-next/assets", binding: "ASSETS" });
  assert.deepEqual(config.vars, { PORTAL_RUNTIME: "worker" });
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  for (const key of ["routes", "route", "account_id"]) assert.ok(!(key in config));
  for (const flag of ["nodejs_compat", "global_fetch_strictly_public"]) {
    assert.ok(config.compatibility_flags.includes(flag));
  }
});

import { parse } from "yaml";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const workflow = parse(readFileSync(".github/workflows/deploy-production-workers.yml", "utf8"));

test("only a main dispatch packages a reachable semver tag and deploys its artifact", () => {
  const { build, package: pack, deploy } = workflow.jobs;
  assert.deepEqual(Object.keys(workflow.on).sort(), ["pull_request", "workflow_dispatch"]);
  assert.equal(workflow.on.workflow_dispatch.inputs.version.required, true);
  assert.equal(build.if, "github.event_name == 'pull_request'");
  for (const job of [pack, deploy]) {
    assert.equal(job.if, "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'");
    assert.equal(job["runs-on"], "ubuntu-latest");
  }
  for (const job of [build, pack]) {
    assert.ok(!job.environment);
    assert.doesNotMatch(JSON.stringify(job), /secrets\.|vars\.PORTAL_WORKER_VARS/);
    const commands = job.steps.map(step => step.run).join("\n");
    assert.match(commands, /GITHUB_SHA="\$\(git rev-parse HEAD\)" npm run build:worker/);
    assert.match(commands, /publish-worker.sh "\$stage" --dry-run/);
  }
  const tag = pack.steps.find(step => step.id === "tag").run;
  assert.ok(tag.includes(String.raw`^v[0-9]+\.[0-9]+\.[0-9]+$`));
  assert.ok(tag.includes('git merge-base --is-ancestor "$revision" "$GITHUB_SHA"'));
  assert.ok(tag.includes('git checkout --detach "$revision"'));
  assert.equal(pack.steps.at(-1).with.path, "bundle/");
  assert.equal(deploy.environment, "workers-production");
  assert.equal(deploy.needs, "package");
  assert.equal(deploy.steps[0].with.ref, "${{ github.sha }}");
  assert.match(deploy.steps[2].run, /npm ci --ignore-scripts/);
  assert.equal(deploy.steps[3].with["artifact-ids"], "${{ needs.package.outputs.artifact }}");
  assert.equal(deploy.steps[4].env.PORTAL_AUTH, "${{ secrets.PORTAL_AUTH }}");
  assert.match(deploy.steps.at(-1).run, /\.revision == env.APP_REVISION/);
});

test("publish keeps the private binding outside the staged artifact and removes it", () => {
  const root = mkdtempSync(join(tmpdir(), "portal-worker-"));
  try {
    const stage = join(root, "stage");
    mkdirSync(stage);
    mkdirSync(join(root, "node_modules/.bin"), { recursive: true });
    copyFileSync("wrangler.jsonc", join(root, "wrangler.jsonc"));
    writeFileSync(join(root, "node_modules/.bin/wrangler"), `#!/bin/bash
set -eu
[[ "$1" == deploy && "$2" == .open-next/worker.js && "$3" == --no-bundle ]]
[[ "$6" == --secrets-file && "$7" != "$PWD/"* && -z "\${PORTAL_AUTH:-}" ]]
jq -e '.portal_auth == "fixture-only"' "$7" >/dev/null
echo "$7"
`, { mode: 0o700 });
    const output = execFileSync("bash", [resolve("scripts/publish-worker.sh"), stage], {
      cwd: root, encoding: "utf8",
      env: { PATH: process.env.PATH, RUNNER_TEMP: root, PORTAL_AUTH: "fixture-only",
        PORTAL_WORKER_VARS: JSON.stringify({ AUTH_URL: "https://portal.example.invalid" }) },
    });
    assert.doesNotMatch(output, /fixture-only/);
    assert.throws(() => readFileSync(output.trim()), { code: "ENOENT" });
    const config = JSON.parse(readFileSync(join(stage, "wrangler.jsonc"), "utf8"));
    assert.deepEqual(config.vars, { AUTH_URL: "https://portal.example.invalid", PORTAL_RUNTIME: "worker" });
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("publish names missing or invalid PORTAL_WORKER_VARS without printing the input", () => {
  const root = mkdtempSync(join(tmpdir(), "portal-vars-"));
  try {
    const stage = join(root, "stage");
    mkdirSync(stage);
    copyFileSync("wrangler.jsonc", join(root, "wrangler.jsonc"));
    const invalid = [undefined, "", "fixture-only{", "null", "[]", '"fixture-only"',
      "{}", '{"AUTH_URL":42}', '{"AUTH_URL":"  "}'];
    for (const value of invalid) {
      const env = { PATH: process.env.PATH, RUNNER_TEMP: root };
      if (value !== undefined) env.PORTAL_WORKER_VARS = value;
      const result = spawnSync("bash", [resolve("scripts/publish-worker.sh"), stage, "--dry-run"],
        { cwd: root, encoding: "utf8", env });
      assert.ok(result.status > 0);
      assert.match(result.stderr, /PORTAL_WORKER_VARS/);
      assert.doesNotMatch(result.stdout + result.stderr, /fixture-only/);
    }
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});
