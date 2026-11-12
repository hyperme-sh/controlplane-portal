export const metadata = { title: "Refresh payout setup" };

import { PayoutSetup } from "../payout-setup";
export default function Page() { return <PayoutSetup callback="refresh" />; }
