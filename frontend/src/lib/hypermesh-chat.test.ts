import { describe, expect, it } from "vitest";

import { curlChat, editorSetup, openaiChat } from "@/lib/hypermesh-chat";

describe("hypermesh chat samples", () => {
  it("uses the chat base URL, bearer key, and catalog model", () => {
    const curl = curlChat("llama-3.1-8b-q4");
    const sdk = openaiChat("llama-3.1-8b-q4");
    const editor = editorSetup();
    for (const sample of [curl, sdk, editor]) {
      expect(sample).toContain("https://chat.test.hyperme.sh/v1");
      expect(sample).not.toContain("lease_id");
      expect(sample).not.toContain("X-Tenant-ID");
    }
    expect(curl).toContain("Authorization: Bearer");
    expect(curl).toContain('"model":"llama-3.1-8b-q4"');
    expect(sdk).toContain('model="llama-3.1-8b-q4"');
    expect(editor).toContain("Base URL:");
    expect(editor).toContain("API key:");
  });
});
