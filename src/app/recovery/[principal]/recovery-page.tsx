"use client";

import { useQuery, useMutation } from "@tanstack/react-query";
import { signIn, useSession } from "next-auth/react";
import { useNetworkAdministrationAvailable } from "@/components/configured-scope-sync";
import { cancelRecovery, currentRecoveryAdmin, readNetworkNotice } from "@/lib/network-recovery";

function utc(seconds: number) {
  const iso = new Date(seconds * 1000).toISOString();
  return <time dateTime={iso}>{iso.replace("T", " ").replace(".000Z", " UTC")}</time>;
}

export function NetworkRecoveryPage({principal}: {principal: string}) {
  const {data: session, status} = useSession();
  const selectedAdmin = useNetworkAdministrationAvailable(principal);
  const query = useQuery({
    queryKey: ["public-network-recovery", principal],
    queryFn: ({signal}) => readNetworkNotice(principal, signal),
    refetchInterval: q => {
      const recovery = q.state.data?.recovery;
      if (recovery?.status !== "pending") return 30000;
      return Math.max(1000, Math.min(30000, recovery.endsAt * 1000 - Date.now()));
    },
    retry: false,
  });
  const notice = query.data;
  const recovery = notice?.recovery;
  const needsSignIn = status === "unauthenticated" || session?.authError === "SignInRequired";
  const token = needsSignIn ? undefined : session?.accessToken;
  const login = useMutation({
    mutationFn: () => signIn("keycloak", { redirectTo: "/recovery/" + encodeURIComponent(principal) }, { prompt: "login" }),
  });
  const subject = session?.accountSubject;
  const authority = useQuery({
    queryKey: ["network-recovery-admin", principal, subject],
    enabled: recovery?.status === "pending" && !selectedAdmin && !!token && !!subject,
    queryFn: ({signal}) => token && subject ? currentRecoveryAdmin(principal, subject, token, signal) : false,
    staleTime: 0,
    retry: false,
  });
  const admin = selectedAdmin || (!!token && !!subject && authority.data === true);
  const cancel = useMutation({
    mutationFn: async () => {
      if (!notice || !admin || !subject || !token) throw Error("Sign in as a current network admin.");
      await cancelRecovery(notice, subject, token);
    },
    onSettled: () => query.refetch(),
  });
  return <main className="mx-auto max-w-3xl space-y-6 px-6 py-12">
    <h1 className="text-3xl font-semibold">Network recovery</h1>
    <p>Network principal <code>{principal}</code></p>
    {query.isPending && <p role="status">Loading recovery history…</p>}
    {query.isError && <p role="alert">Recovery history is unavailable. <button onClick={() => void query.refetch()}>Retry</button></p>}
    {query.isSuccess && !recovery && <p>No recovery is pending.</p>}
    {query.isSuccess && recovery && <section className="space-y-3" aria-label="Recovery status">
      {recovery.status === "frozen" ? <p>Recovery is frozen until identity is proven out of band.</p> : <>
        <p role="status">{ {pending: "Recovery pending", cancelled: "Recovery cancelled", effective: "Recovery effective"}[recovery.status] }</p>
        <p>Public notice recorded {utc(recovery.recordedAt)}</p>
        <p>72-hour wait ends {utc(recovery.endsAt)}</p>
        {recovery.status === "pending" && admin && token && subject &&
          <button type="button" className="rounded border px-3 py-2" disabled={cancel.isPending}
            onClick={() => cancel.mutate()}>Cancel recovery</button>}
        {recovery.status === "pending" && needsSignIn &&
          <button type="button" className="underline" disabled={login.isPending} onClick={() => login.mutate()}>
            Sign in as a network admin
          </button>}
        {login.isError && <p role="alert">Sign-in could not start. Please try again.</p>}
        {cancel.isError && <p role="alert">{cancel.error.message}</p>}
      </>}
    </section>}
    {query.isSuccess && notice && <details><summary>Signed records and public founding key</summary>
      <pre className="mt-3 overflow-x-auto rounded border p-4 text-sm">{JSON.stringify({
        founderKey: notice.founderKey, genesis: notice.genesis, entries: notice.entries,
      }, null, 2)}</pre>
    </details>}
  </main>;
}
