export const metadata = { title: "Hosted settlement" };
import { HostedAccountingEntry } from "@/components/accounting-overview";
export default function Page() { return <HostedAccountingEntry operation="settle" title="Hosted settlement" />; }
