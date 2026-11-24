import { PayoutSetup } from "../payout-setup";

export const metadata = { title: "Host payout setup" };

export default function Page() {
  return <PayoutSetup callback="return" />;
}
