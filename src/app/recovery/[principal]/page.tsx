import { NetworkRecoveryPage } from "./recovery-page";

export const metadata = { title: "Network recovery" };

export default async function Page({ params }: { params: Promise<{ principal: string }> }) {
  return <NetworkRecoveryPage principal={(await params).principal} />;
}
