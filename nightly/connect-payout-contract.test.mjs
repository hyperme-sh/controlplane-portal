import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const client = fileURLToPath(new URL("./connect-payout-contract.mjs", import.meta.url));
const ready = {
  mode: "live",
  identity: "verified",
  destination: "verified",
  schedules_confirmed: true,
  access_state: "active",
  payout_controls_ready: true,
  location_verified: true,
  transfers_enabled: true,
  payouts_enabled: true,
};

function run(response) {
  return spawnSync(process.execPath, [client], {
    encoding: "utf8",
    input: JSON.stringify(response) + "\n",
    timeout: 5_000,
  });
}

test("the payout client requests and accepts the Payment readiness summary", () => {
  const result = run(ready);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { path: "native-readiness?summary=true" });
});

test("the payout client fails when the current owner and bank checks are absent", () => {
  const result = run({ ...ready, payout_controls_ready: false, approval_current: true });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Current owner and bank checks could not be confirmed/);
});
