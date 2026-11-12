/** Preserve signed-64-bit accounting amounts before JSON rounds them to doubles. */
export function parseAccountingJson(text: string): unknown {
  return JSON.parse(text, (key, value: unknown, context?: { source?: string }) => {
    if (key !== "amount" || typeof value !== "number") return value;
    if (context?.source) return context.source;
    if (Number.isSafeInteger(value)) return String(value);
    throw new Error("Exact accounting amount is unavailable");
  });
}
