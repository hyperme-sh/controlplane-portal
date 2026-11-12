export const metadata = { title: "Host registration approval" };

import { HostRegistrationApproval } from "./registration-approval";

export default async function Page({
  params,
}: {
  params: Promise<{ requestId: string }>;
}) {
  const { requestId } = await params;
  return <HostRegistrationApproval requestId={requestId} />;
}
