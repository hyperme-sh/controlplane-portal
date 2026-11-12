export const metadata = { title: "Host accounting" };
import { HostedAccountingEntry } from "@/components/accounting-overview";
export default function Page() { return <HostedAccountingEntry operation="settle" title="Host accounting" />; }
