const nativeCallers = new Set([
  'FyberLabs/infra/.github/workflows/nightly-integration.yml@refs/heads/main',
  'FyberLabs/infra/.github/workflows/renter-loop.yml@refs/heads/main',
  'FyberLabs/infra/.github/workflows/independent-browser.yml@refs/heads/main',
]);

/** Validate the caller before reading any private fixture configuration.
 * @param {Record<string, string | undefined>} env
 */
export function requireAccountingContext(env) {
  const ownerManual = env.GITHUB_EVENT_NAME === 'workflow_dispatch'
    && env.GITHUB_ACTOR === 'cchamilt'
    && env.GITHUB_TRIGGERING_ACTOR === 'cchamilt';
  const nativeCaller = nativeCallers.has(env.GITHUB_WORKFLOW_REF ?? '')
    && (env.GITHUB_EVENT_NAME === 'schedule' || ownerManual);
  const appScheduled = env.GITHUB_EVENT_NAME === 'workflow_dispatch'
    && env.GITHUB_WORKFLOW_REF === 'FyberLabs/infra/.github/workflows/external-scheduled.yml@refs/heads/main'
    && env.CI_SCHEDULER_ENABLED === 'true'
    && /^[1-9][0-9]*$/.test(env.CI_SCHEDULER_ACTOR_ID ?? '')
    && env.GITHUB_ACTOR_ID === env.CI_SCHEDULER_ACTOR_ID
    && Boolean(env.GITHUB_ACTOR)
    && env.GITHUB_ACTOR === env.GITHUB_TRIGGERING_ACTOR
    && env.GITHUB_RUN_ATTEMPT === '1'
    && /^browser-[0-9]{8}T[0-9]{2}37Z$/.test(env.CI_SCHEDULER_OCCURRENCE ?? '');
  if (env.GITHUB_ACTIONS !== 'true'
      || env.GITHUB_REPOSITORY !== 'hyperme-sh/controlplane-portal'
      || env.GITHUB_REF !== 'refs/heads/main'
      || env.NIGHTLY_SUITE !== 'portal-accounting-browser'
      || !(nativeCaller || appScheduled)) {
    throw new Error('Authorized accounting batch context required');
  }
}
