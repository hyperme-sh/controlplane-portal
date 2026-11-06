/** True when this response rejected the credential the browser is still presenting. */
export function rejectedPresentedCredential(input: {
  status: number;
  authorization: string | null;
  tenantId: string | null;
  accessToken: string | null;
  currentTenantId: string | null;
}): boolean {
  return input.status === 401
    && Boolean(input.accessToken)
    && input.authorization === `Bearer ${input.accessToken}`
    && input.tenantId === input.currentTenantId;
}
