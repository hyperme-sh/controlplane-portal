import test from 'node:test';
import assert from 'node:assert/strict';
import {scheduledDeviceTransfer} from './device-transfer-context.mjs';
test('only the central scheduled main adapter may start browser work',()=>{
 const env={GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'schedule',NIGHTLY_SUITE:'portal-device-transfer',GITHUB_WORKFLOW_REF:'FyberLabs/infra/.github/workflows/nightly-integration.yml@refs/heads/main',GITHUB_REPOSITORY:'hyperme-sh/controlplane-portal',GITHUB_REF:'refs/heads/main'};
 assert.equal(scheduledDeviceTransfer(env),true);for(const key of Object.keys(env))assert.equal(scheduledDeviceTransfer({...env,[key]:'other'}),false);assert.equal(scheduledDeviceTransfer({...env,GITHUB_EVENT_NAME:'workflow_dispatch'}),false);
});
