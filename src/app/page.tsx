import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ExperimentWelcome } from "@/components/experiment-welcome";
export default async function Home() {
  if (process.env.PORTAL_EXPERIMENTS_ENABLED !== "1" && !(await cookies()).has("__Host-portal-experiment-consent")) redirect("/dashboard");
  return <main className="mx-auto max-w-xl space-y-6 px-6 py-16">
    <ExperimentWelcome />
    <p>Sign in to manage your organizations, compute and account.</p>
    <Link href="/login" className="inline-flex rounded bg-primary px-4 py-2 text-primary-foreground">Sign in</Link>
  </main>;
}
