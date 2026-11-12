"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import {
  useApiKeysList,
  useCreateApiKey,
  useRenameApiKey,
  useRevokeApiKey,
  type RenterApiKey,
} from "@/hooks/use-api-keys";
import { usePortalControls } from "@/hooks/use-portal-controls";

type KeyPurpose = "renter" | "service";

function whenLabel(iso: string | null | undefined, empty: string): string {
  if (!iso) return empty;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return empty;
  return parsed.toISOString().slice(0, 16).replace("T", " ");
}

function leaseLabel(key: RenterApiKey): string {
  if (!key.mapped_lease) return "none";
  const catalog = key.mapped_lease.catalog_id || "lease";
  return `${catalog} · ${key.mapped_lease.lease_id}`;
}

export function RenterKeysPage() {
  const selectedLease = useSearchParams().get("lease");
  const { data: controls } = usePortalControls();
  const keys = useApiKeysList();
  const createKey = useCreateApiKey();
  const revokeKey = useRevokeApiKey();
  const renameKey = useRenameApiKey();
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState<KeyPurpose>("renter");
  const [lastSecret, setLastSecret] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const list = (Array.isArray(keys.data) ? keys.data : []).filter(
    (key) => key.purpose !== "ir"
  );

  return (
    <div className="space-y-6">
      <header>
        <h1>Keys</h1>
        {selectedLease && <Link href={`/dashboard/hypermesh/renter/access?lease=${encodeURIComponent(selectedLease)}`}>Return to rental instructions</Link>}
        <p className="hm-muted mt-1 text-sm">
          Purpose is renter or service. IR mint is not on this page. A key is
          tenant-owned and keeps working across leases.
        </p>
      </header>
      {controls?.can_mint_keys && (
        <section className="hm-panel">
          <h2>Mint key</h2>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="hm-renter-key-name">Name</label>
              <input
                id="hm-renter-key-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="hm-renter-key-purpose">Purpose</label>
              <select
                id="hm-renter-key-purpose"
                value={purpose}
                onChange={(e) => {
                  const next = e.target.value;
                  if (next === "renter" || next === "service") setPurpose(next);
                }}
              >
                <option value="renter">renter</option>
                <option value="service">service</option>
              </select>
            </div>
            <button
              type="button"
              className="hm-btn"
              disabled={createKey.isPending}
              onClick={async () => {
                const res = await createKey.mutateAsync({
                  name: name || null,
                  purpose,
                });
                const raw = res as { api_key?: string; secret_plaintext?: string };
                setLastSecret(raw.api_key ?? raw.secret_plaintext ?? null);
              }}
            >
              Mint key
            </button>
          </div>
          {lastSecret && (
            <p className="hm-mono mb-3 mt-3 break-all text-xs">Copy now: {lastSecret}</p>
          )}
        </section>
      )}
      <section className="hm-panel">
        <h2>Issued</h2>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Prefix</th>
              <th>Created</th>
              <th>Last used</th>
              <th>Current mapped lease</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {list.map((key) => (
              <tr key={key.id}>
                <td>
                  {editingId === key.id ? (
                    <input
                      aria-label={`Rename ${key.key_prefix}`}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                    />
                  ) : (
                    key.name ?? key.key_prefix
                  )}
                </td>
                <td className="hm-mono">{key.key_prefix}</td>
                <td>{whenLabel(key.created_at, "—")}</td>
                <td>{whenLabel(key.last_used_at, "never")}</td>
                <td>{leaseLabel(key)}</td>
                <td>
                  {!key.revoked_at && controls?.can_mint_keys && (
                    <span className="flex flex-wrap gap-2">
                      {editingId === key.id ? (
                        <button
                          type="button"
                          className="hm-btn"
                          disabled={renameKey.isPending}
                          onClick={async () => {
                            await renameKey.mutateAsync({
                              keyId: key.id,
                              name: editName || null,
                            });
                            setEditingId(null);
                          }}
                        >
                          Save
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="hm-btn"
                          onClick={() => {
                            setEditingId(key.id);
                            setEditName(key.name ?? "");
                          }}
                        >
                          Rename
                        </button>
                      )}
                      <button
                        type="button"
                        className="hm-btn hm-btn-danger"
                        disabled={revokeKey.isPending}
                        onClick={() => revokeKey.mutate(key.id)}
                      >
                        Revoke
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
