/** Router chat door. The portal does not accept completions. */

export const HYPERMESH_CHAT_ORIGIN = (
  process.env.NEXT_PUBLIC_HYPERMESH_CHAT_URL ?? "https://chat.test.hyperme.sh"
).replace(/\/$/, "");

export const LEASE_ID_PLACEHOLDER = "LEASE_ID";

export function chatCompletionsUrl(origin = HYPERMESH_CHAT_ORIGIN): string {
  return `${origin}/v1/chat/completions`;
}

export function curlChat(leaseId: string, origin = HYPERMESH_CHAT_ORIGIN): string {
  return [
    `curl -sS ${chatCompletionsUrl(origin)} \\`,
    `  -H "Authorization: Bearer $HYPERMESH_API_KEY" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '{"lease_id":"${leaseId}","messages":[{"role":"user","content":"hello"}]}'`,
  ].join("\n");
}

export function openaiChat(leaseId: string, origin = HYPERMESH_CHAT_ORIGIN): string {
  return [
    "from openai import OpenAI",
    "",
    "client = OpenAI(",
    `    base_url="${origin}/v1",`,
    "    api_key=\"YOUR_RENTER_KEY\",",
    ")",
    "client.chat.completions.create(",
    "    model=\"hypermesh\",",
    `    extra_body={"lease_id": "${leaseId}"},`,
    "    messages=[{\"role\": \"user\", \"content\": \"hello\"}],",
    ")",
  ].join("\n");
}
