import Link from "next/link";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold">Panopticon console</h1>
      <div className="flex gap-4">
        <Link
          href="/login"
          className="rounded-lg bg-neutral-900 px-4 py-2 text-white dark:bg-neutral-100 dark:text-neutral-900"
        >
          Login
        </Link>
        <Link
          href="/dashboard"
          className="rounded-lg border border-neutral-300 px-4 py-2 dark:border-neutral-600"
        >
          Dashboard
        </Link>
      </div>
    </main>
  );
}
