"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { useTenantSession } from "@/components/tenant-session-context";
import { useEdgeQueryEnabled } from "@/hooks/use-query-enabled";
import { useTenant } from "@/lib/tenant-context";
import { hypermeshFetch } from "@/lib/portal-fetch";

const taskSchema = z.object({ id: z.uuid(), status: z.enum(["queued", "delivered", "completed", "failed", "cancelled", "unknown"]), cancel_requested: z.boolean().optional() });
const botSchema = z.object({
  bot_id: z.uuid(), platform: z.string(), mode: z.enum(["interactive", "container"]),
  capabilities: z.array(z.string()), online: z.boolean(), revoked: z.boolean(),
  desired: z.enum(["paused", "running", "stopped"]),
  assignment: z.object({ id: z.uuid(), session_id: z.uuid(), expires_at: z.number() }).nullable(),
  tasks: z.array(taskSchema),
});
const pageSchema = z.object({ bots: z.array(botSchema), next_cursor: z.uuid().nullable() });
type Bot = z.infer<typeof botSchema>;
const BASE = "/api/v1/hypermesh/bots";

export function BotsPage() {
  const { tenantId } = useTenant();
  const { tokenKind, accessToken, switching } = useTenantSession();
  const enabled = useEdgeQueryEnabled();
  if (!enabled || switching || tokenKind !== "tenant_session" || !accessToken || !tenantId) {
    return <section><h1>Your bots</h1><p>Sign in and select your account to manage bots.</p></section>;
  }
  // A changed credential remounts the page and discards all prior-owner state.
  // The key is internal React state; it is not rendered or used as a cache key.
  return <OwnerBots key={`${tenantId}:${accessToken}`} />;
}

function OwnerBots() {
  const [bots, setBots] = useState<Bot[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [platform, setPlatform] = useState("linux");
  const [mode, setMode] = useState("interactive");
  const [credential, setCredential] = useState<{ bot: string; value: string } | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    let current = true;
    let pending = false;
    const load = async () => {
      if (pending) return;
      pending = true;
      try {
        const data = pageSchema.parse(await hypermeshFetch(BASE + (cursor ? `?after=${cursor}` : ""), { signal: abort.signal, cache: "no-store" }));
        if (current) { setBots(data.bots); setNext(data.next_cursor); setError(""); }
      } catch (e) {
        if (current && !abort.signal.aborted) { setBots([]); setError(e instanceof Error ? e.message : "Bots are unavailable."); }
      } finally { pending = false; if (current) setLoading(false); }
    };
    setLoading(true);
    void load();
    const interval = setInterval(() => void load(), 5000);
    return () => { current = false; abort.abort(); clearInterval(interval); };
  }, [cursor, revision]);

  async function change(path: string, body?: unknown): Promise<unknown> {
    setBusy(true); setError("");
    try {
      const value = await hypermeshFetch(BASE + path, { method: "POST",
        body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
      setRevision(n => n + 1);
      return value;
    } catch (e) {
      setError(e instanceof Error ? e.message : "The change was refused.");
      throw e;
    } finally { setBusy(false); }
  }

  async function enroll() {
    try {
      const result = z.object({ bot: botSchema, credential: z.string().regex(/^hm_bot_[a-f0-9]{64}$/) }).parse(
        await change("", { mode, platform, capabilities: ["desktop"] }));
      setCredential({ bot: result.bot.bot_id, value: result.credential });
    } catch (e) { if (e instanceof z.ZodError) setError("Registration response could not be read. Refresh the list before retrying."); }
  }

  return <div className="space-y-6">
    <header><h1>Your bots</h1><p>Assign your Visor companions to sessions and manage their remote work.</p></header>
    {error && <p role="alert">{error}</p>}
    <details className="hm-panel"><summary>Add a bot</summary>
      <div className="flex flex-wrap items-end gap-3 py-3">
        <label>Platform <select aria-label="Platform" value={platform} onChange={e => setPlatform(e.target.value)}>
          <option value="linux">Linux</option><option value="macos">macOS</option>
        </select></label>
        <label>Runs on <select aria-label="Runs on" value={mode} onChange={e => setMode(e.target.value)}>
          <option value="interactive">My desktop</option><option value="container">Dedicated container</option>
        </select></label>
        <button type="button" disabled={busy || credential !== null} onClick={() => void enroll()}>Register bot</button>
      </div>
      <p>Desktop access still needs local consent in Visor. Registering a container does not enable unattended operation.</p>
    </details>
    {credential && <section className="hm-panel" aria-label="New bot credential">
      <h2>Save your bot credential</h2><p>Bot: <code>{credential.bot}</code></p>
      <p>This credential is shown only now. Save it in your private Visor token file, outside prompts and shared files.</p>
      <label>Bot credential <input type="password" readOnly value={credential.value} /></label>
      <button type="button" onClick={() => { void navigator.clipboard.writeText(credential.value).catch(() => setError("Clipboard unavailable. Select and copy the credential field.")); }}>Copy credential</button>
      <button type="button" onClick={() => setCredential(null)}>I saved it</button>
      <p><a href="https://github.com/hyperme-sh/hypermesh-visor/blob/main/docs/remote-bots.md" target="_blank" rel="noreferrer">Connect this bot to Visor</a></p>
    </section>}
    {loading ? <p role="status">Loading bots…</p> : bots.length === 0 && !error ? <p>No bots on this page.</p> : null}
    {bots.map(bot => <BotCard key={bot.bot_id} bot={bot} busy={busy} change={change} />)}
    <div className="flex gap-3">
      {cursor && <button disabled={busy} onClick={() => setCursor(null)}>First page</button>}
      {next && <button disabled={busy} onClick={() => setCursor(next)}>Next page</button>}
    </div>
  </div>;
}

function BotCard({ bot, busy, change }: { bot: Bot; busy: boolean; change: (path: string, body?: unknown) => Promise<unknown> }) {
  const [session, setSession] = useState("");
  const [assignmentError, setAssignmentError] = useState("");
  const active = bot.tasks.filter(t => ["queued", "delivered"].includes(t.status));
  const disabled = busy || bot.revoked;
  const act = (action: string) => { void change(`/${bot.bot_id}/control`, { action }).catch(() => {}); };
  async function assign() {
    const parsed = z.uuid().safeParse(session.trim());
    if (!parsed.success) { setAssignmentError("Enter the session ID shown by your local Visor."); return; }
    setAssignmentError("");
    try { await change(`/${bot.bot_id}/assignment`, { assignment_id: crypto.randomUUID(), session_id: parsed.data, expires_at: Math.floor(Date.now() / 1000) + 3600 }); }
    catch { /* The page displays the owner response. */ }
  }
  return <section className="hm-panel space-y-3" aria-label={`Bot ${bot.bot_id}`}>
    <h2>{bot.platform} · {bot.mode === "container" ? "Container" : "Desktop"}</h2>
    <p><code>{bot.bot_id}</code></p>
    <p>{bot.revoked ? "Revoked" : bot.online ? "Online" : "Offline"} · {bot.desired}</p>
    <p>Capabilities: {bot.capabilities.join(", ")}</p>
    <p>{bot.assignment ? <>Session <code>{bot.assignment.session_id}</code> · expires {new Date(bot.assignment.expires_at * 1000).toLocaleTimeString()}</> : "No assigned session"}</p>
    <div className="flex flex-wrap gap-3">
      <button disabled={disabled || !bot.assignment || bot.assignment.expires_at * 1000 <= Date.now()} onClick={() => act("resume")}>Allow remote queue</button>
      <button disabled={disabled} onClick={() => act("pause")}>Pause</button>
      <button disabled={disabled} onClick={() => act("stop")}>Stop</button>
    </div>
    <details><summary>Assignment and access</summary>
      <label>Local session ID <input aria-label={`Local session ID for ${bot.bot_id}`} value={session} onChange={e => setSession(e.target.value)} /></label>
      <button disabled={disabled} onClick={() => void assign()}>Assign for one hour</button>
      {assignmentError && <p role="alert">{assignmentError}</p>}
      <p>Use the same session selected in your local Visor. Local consent is still required.</p>
      <details><summary>Revoke this bot</summary><p>This permanently disables its credential and stops further delivery.</p>
        <button disabled={disabled} onClick={() => act("revoke")}>Revoke credential</button>
      </details>
    </details>
    <h3>Current work</h3>
    {active.length === 0 ? <p>No queued or active tasks.</p> : <ul>{active.map(task => <li key={task.id}>
      <code>{task.id}</code> · {task.cancel_requested ? "Cancellation requested" : task.status}
      <button disabled={disabled || task.cancel_requested} onClick={() => { void change(`/${bot.bot_id}/tasks/${task.id}/cancel`).catch(() => {}); }}>Cancel task</button>
    </li>)}</ul>}
    <details><summary>Recent task status</summary><ul>{bot.tasks.slice(-10).reverse().map(task => <li key={task.id}><code>{task.id}</code> · {task.status}</li>)}</ul></details>
  </section>;
}
