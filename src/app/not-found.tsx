import { PageRecovery } from "@/components/page-recovery";

export const metadata = { title: "Page unavailable" };

export default function NotFound() {
  return <PageRecovery missing />;
}
