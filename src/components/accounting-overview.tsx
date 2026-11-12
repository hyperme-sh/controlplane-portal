"use client";
import { displayQuota } from "@/lib/accounting-display";
import { useAccountingBalances, useAccountingCapabilities } from "@/hooks/use-accounting";

export function AccountingOverview() {
  const balances = useAccountingBalances();
  const caps = balances.capabilities;
  if (!caps.scope.enabled) return <p>Select an authorized organization to view quotas.</p>;
  if (caps.isError || balances.isError) return <p role="alert">Quotas are unavailable. <button onClick={() => { void caps.refetch(); void balances.refetch(); }}>Retry quotas</button></p>;
  if (caps.data && !caps.data.operations.includes("balance")) return <p>Quota balances are not supported by this backend.</p>;
  if (!caps.data || !balances.data) return <p role="status">Loading quotas…</p>;
  return <section aria-label="Accounting quotas" className="space-y-4">
    <h2>Quotas and usage</h2>
    <table><thead><tr><th>Unit</th><th>Available</th><th>Reserved</th><th>Used</th></tr></thead>
      <tbody>{balances.data.map(row => <tr key={row.available.unit}><th scope="row">{row.available.unit === "milliseconds" ? "Lease hours" : row.available.unit}</th>
        <td>{displayQuota(row.available)}</td><td>{displayQuota(row.reserved)}</td><td>{displayQuota(row.consumed)}</td></tr>)}</tbody></table>
    <p>Actions remain subject to the serving service’s authorization.</p>
  </section>;
}

/** The neutral build contains no embedded hosted payment provider UI. */
export function HostedAccountingEntry({ title, operation = "checkout" }: { title: string; operation?: "checkout" | "settle" }) {
  const caps = useAccountingCapabilities();
  const url = caps.data?.hosted_module;
  return <section className="space-y-4"><h1>{title}</h1><AccountingOverview />
    {caps.data?.checkout && (operation === "checkout" || caps.data.operations.includes("settle")) && url ? <a href={url} rel="noopener noreferrer">Open hosted payments</a> :
      <p>Hosted checkout and settlement are not available for this organization.</p>}
  </section>;
}
