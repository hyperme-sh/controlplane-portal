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
