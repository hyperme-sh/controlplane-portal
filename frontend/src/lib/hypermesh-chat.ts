/** Router chat door. The portal does not accept completions. */

export const HYPERMESH_CHAT_ORIGIN = (
  process.env.NEXT_PUBLIC_HYPERMESH_CHAT_URL ?? "https://chat.test.hyperme.sh"
).replace(/\/$/, "");

export const DEFAULT_CHAT_MODEL = "llama-3.1-8b-q4";

export function chatCompletionsUrl(origin = HYPERMESH_CHAT_ORIGIN): string {
  return `${origin}/v1/chat/completions`;
}

export function curlChat(model = DEFAULT_CHAT_MODEL, origin = HYPERMESH_CHAT_ORIGIN): string {
  return [
    `curl -sS ${chatCompletionsUrl(origin)} \\`,
    `  -H "Authorization: Bearer $HYPERMESH_API_KEY" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '{"model":"${model}","messages":[{"role":"user","content":"hello"}]}'`,
  ].join("\n");
}

export function openaiChat(model = DEFAULT_CHAT_MODEL, origin = HYPERMESH_CHAT_ORIGIN): string {
  return [
    "from openai import OpenAI",
    "",
    "client = OpenAI(",
    `    base_url="${origin}/v1",`,
    '    api_key="YOUR_RENTER_KEY",',
    ")",
    "client.chat.completions.create(",
    `    model="${model}",`,
    '    messages=[{"role": "user", "content": "hello"}],',
    ")",
  ].join("\n");
}

export function editorSetup(origin = HYPERMESH_CHAT_ORIGIN): string {
  return [
    "Editor setup (Cursor, VS Code Copilot BYOK, Continue, Cline):",
    `Base URL: ${origin}/v1`,
    "API key: your renter key. Authorization is Bearer only.",
    "Do not send a tenant header or a lease id.",
  ].join("\n");
}
