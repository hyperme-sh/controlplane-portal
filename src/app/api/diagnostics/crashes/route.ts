import { parseBrowserCrash } from "@/lib/crash-contract";
import { sendCrash } from "@/lib/crash-server";

export const runtime = "nodejs";
let windowStart = 0;
let count = 0;
export async function POST(request: Request) {
  const origin = new URL(process.env.AUTH_URL || request.url).origin;
  if (request.headers.get("origin") !== origin) return new Response(null, { status: 403 });
  if (!request.headers.get("content-type")?.startsWith("application/json")) return new Response(null, { status: 415 });
  const now = Date.now();
  if (now - windowStart >= 60_000) { windowStart = now; count = 0; }
  if (++count > 120) return new Response(null, { status: 429 });
  // Cap streamed bodies too: Content-Length is not trusted.
  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; void reader.cancel().catch(() => {}); }, 3000);
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2048) { await reader.cancel(); return new Response(null, { status: 413 }); }
      chunks.push(value);
    }
    if (timedOut) return new Response(null, { status: 408 });
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const report = parseBrowserCrash(JSON.parse(new TextDecoder().decode(bytes)));
    if (!report) return new Response(null, { status: 400 });
    return new Response(null, { status: await sendCrash(report) ? 204 : 503 });
  } catch { return new Response(null, { status: 400 }); }
  finally { clearTimeout(timer); reader.releaseLock(); }
}
