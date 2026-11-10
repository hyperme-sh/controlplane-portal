import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const inputs = JSON.parse(readFileSync(new URL('../contracts/owner-inputs.json', import.meta.url), 'utf8'));
const raw = readFileSync(new URL('../contracts/openapi-v1.json', import.meta.url));
const spec = JSON.parse(raw);
assert.equal(inputs.schema_version, 1);
assert.equal(inputs.public_contract_sha256, createHash('sha256').update(raw).digest('hex'), 'Owner provenance differs from the committed contract');
assert.equal(inputs.public_paths, Object.keys(spec.paths).length);
assert.equal(inputs.schemas, Object.keys(spec.components.schemas).length);
console.log('Owner contract bytes and provenance match');
