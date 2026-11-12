export const metadata = { title: "Return from payout setup" };

import { PayoutSetup } from "../payout-setup";
export default function Page() { return <PayoutSetup callback="return" />; }
