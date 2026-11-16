const callers = new Set([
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
  if (env.GITHUB_ACTIONS !== 'true'
      || env.GITHUB_REPOSITORY !== 'hyperme-sh/controlplane-portal'
      || env.GITHUB_REF !== 'refs/heads/main'
      || env.NIGHTLY_SUITE !== 'portal-accounting-browser'
      || !callers.has(env.GITHUB_WORKFLOW_REF ?? '')
      || (env.GITHUB_EVENT_NAME !== 'schedule' && !ownerManual)) {
    throw new Error('Authorized accounting batch context required');
  }
}
