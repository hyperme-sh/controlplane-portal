import test from 'node:test';
import assert from 'node:assert/strict';
import { requireAccountingContext } from './accounting-context.mjs';

const base = {
  GITHUB_ACTIONS: 'true',
  GITHUB_REPOSITORY: 'hyperme-sh/controlplane-portal',
  GITHUB_REF: 'refs/heads/main',
  NIGHTLY_SUITE: 'portal-accounting-browser',
  GITHUB_EVENT_NAME: 'schedule',
  GITHUB_WORKFLOW_REF: 'FyberLabs/infra/.github/workflows/nightly-integration.yml@refs/heads/main',
};

for (const workflow of ['nightly-integration', 'renter-loop', 'independent-browser']) {
  const context = { ...base, GITHUB_WORKFLOW_REF: `FyberLabs/infra/.github/workflows/${workflow}.yml@refs/heads/main` };
  test(`${workflow} accepts its schedule and owner dispatch`, () => {
    assert.doesNotThrow(() => requireAccountingContext(context));
    assert.doesNotThrow(() => requireAccountingContext({ ...context,
      GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_ACTOR: 'cchamilt', GITHUB_TRIGGERING_ACTOR: 'cchamilt' }));
  });
  test(`${workflow} refuses missing or different manual actors`, () => {
    for (const actor of [undefined, 'someone-else', 'cchamilt']) {
      for (const triggering of [undefined, 'someone-else', 'cchamilt']) {
        if (actor === 'cchamilt' && triggering === 'cchamilt') continue;
        assert.throws(() => requireAccountingContext({ ...context,
          GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_ACTOR: actor, GITHUB_TRIGGERING_ACTOR: triggering }),
        /Authorized accounting batch context required/);
      }
    }
  });
}

test('refuses unrelated events, caller, owner, branch, suite, and local contexts', () => {
  const wrong = [
    { GITHUB_EVENT_NAME: 'push' }, { GITHUB_EVENT_NAME: 'pull_request' },
    { GITHUB_EVENT_NAME: 'workflow_call' }, { GITHUB_ACTIONS: 'false' },
    { GITHUB_REPOSITORY: 'someone/controlplane-portal' }, { GITHUB_REF: 'refs/pull/1/merge' },
    { NIGHTLY_SUITE: 'portal-browser' },
    { GITHUB_WORKFLOW_REF: 'FyberLabs/infra/.github/workflows/independent-integration.yml@refs/heads/main' },
    { GITHUB_WORKFLOW_REF: 'FyberLabs/infra/.github/workflows/independent-observation.yml@refs/heads/main' },
    { GITHUB_WORKFLOW_REF: 'FyberLabs/infra/.github/workflows/unrelated.yml@refs/heads/main' },
    { GITHUB_WORKFLOW_REF: base.GITHUB_WORKFLOW_REF.replace('refs/heads/main', 'refs/heads/feature') },
  ];
  for (const override of wrong) assert.throws(() => requireAccountingContext({ ...base, ...override }));
  for (const key of Object.keys(base)) assert.throws(() => requireAccountingContext({ ...base, [key]: undefined }));
  assert.throws(() => requireAccountingContext({}));
});
