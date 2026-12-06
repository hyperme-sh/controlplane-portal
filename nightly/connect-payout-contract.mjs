import assert from "node:assert/strict";
import { createInterface } from "node:readline";
import {
  payoutReadinessMessage,
  readPayoutReadiness,
} from "../src/lib/connect-payout-readiness.ts";

// The isolated Payment fixture answers this request with its real route response.
const input = createInterface({ input: process.stdin, terminal: false });
const replies = input[Symbol.asyncIterator]();
try {
  const readiness = await readPayoutReadiness(async path => {
    process.stdout.write(JSON.stringify({ path }) + "\n");
    const reply = await replies.next();
    assert.equal(reply.done, false, "Payment readiness response is missing");
    return JSON.parse(reply.value);
  }, true);
  assert.equal(payoutReadinessMessage(readiness), "USD payout setup checks passed.");
} finally {
  input.close();
}
