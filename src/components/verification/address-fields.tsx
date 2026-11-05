"use client";

import { useEffect, useRef, useState } from "react";
import { verificationRequest } from "@/lib/verification";

export type PostalAddress = { line1: string; line2: string; city: string; state: string; postal_code: string; country: string };
export const emptyUSAddress: PostalAddress = { line1: "", line2: "", city: "", state: "", postal_code: "", country: "US" };

export function AddressFields({ original, value, onChange }: { original?: string; value: PostalAddress; onChange: (address: PostalAddress) => void }) {
  const [suggestions, setSuggestions] = useState<PostalAddress[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  useEffect(() => { generation.current++; setSuggestions([]); setMessage(""); setBusy(false); }, [value, original]);
  useEffect(() => () => { generation.current++; }, []);
  async function lookup(clean: boolean) {
    const ticket = ++generation.current;
    setBusy(true); setMessage("");
    try {
      if (clean) {
        const result = await verificationRequest<{ status: string; address: PostalAddress | null }>(original, "addresses/clean", value);
        if (ticket !== generation.current) return;
        if (result.status === "verified" && result.address) onChange(result.address);
        else setMessage("Check the address and include the apartment or unit.");
      } else {
        const result = await verificationRequest<{ suggestions: PostalAddress[] }>(original, "addresses/autocomplete", { query: value.line1, country: value.country });
        if (ticket !== generation.current) return;
        setSuggestions(result.suggestions);
        if (!result.suggestions.length) setMessage("No suggestions found. You can enter the address manually.");
      }
    } catch { if (ticket === generation.current) setMessage("Address assistance is unavailable. You can enter the address manually."); }
    finally { if (ticket === generation.current) setBusy(false); }
  }
  return <fieldset className="space-y-2">
    <legend>Postal address</legend>
    {([ ["line1", "Street address"], ["line2", "Apartment or unit"], ["city", "City"], ["state", "State or province"], ["postal_code", "Postal code"] ] as const).map(([field, label]) =>
      <label className="block" key={field}>{label}<input value={value[field]} maxLength={field === "line1" ? 200 : field === "postal_code" ? 20 : 100} required={field !== "line2"} onChange={event => onChange({ ...value, [field]: event.target.value })} /></label>)}
    <button type="button" disabled={busy || value.line1.trim().length < 3} onClick={() => void lookup(false)}>Find address suggestions</button>
    <button type="button" disabled={busy || !value.line1 || !value.city || !value.state || !value.postal_code} onClick={() => void lookup(true)}>Standardize address</button>
    {suggestions.length > 0 && <ul>{suggestions.map((address, index) => <li key={index}><button type="button" onClick={() => onChange(address)}>{address.line1}, {address.city}, {address.state} {address.postal_code}</button></li>)}</ul>}
    {message && <p role="status">{message}</p>}
  </fieldset>;
}
