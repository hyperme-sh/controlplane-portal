import { PayoutSetup } from "../payout-setup";

export const metadata = { title: "Resume host payout setup" };

export default function Page() {
  return <PayoutSetup callback="refresh" />;
}
