export function scheduledDeviceTransfer(env){
 return env.GITHUB_ACTIONS==='true'&&env.GITHUB_EVENT_NAME==='schedule'&&env.NIGHTLY_SUITE==='portal-device-transfer'&&env.GITHUB_WORKFLOW_REF==='FyberLabs/infra/.github/workflows/nightly-integration.yml@refs/heads/main'&&env.GITHUB_REPOSITORY==='hyperme-sh/controlplane-portal'&&env.GITHUB_REF==='refs/heads/main';
}
