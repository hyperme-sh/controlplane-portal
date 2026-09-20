"use client";

import { useState } from "react";

import {
  useApiKeysList,
  useCreateApiKey,
  useRevokeApiKey,
} from "@/hooks/use-api-keys";
import { usePortalControls } from "@/hooks/use-portal-controls";

type KeyPurpose = "renter" | "service";

export function RenterKeysPage() {
  const { data: controls } = usePortalControls();
  const keys = useApiKeysList();
  const createKey = useCreateApiKey();
  const revokeKey = useRevokeApiKey();
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState<KeyPurpose>("renter");
  const [lastSecret, setLastSecret] = useState<string | null>(null);
  const list = (Array.isArray(keys.data) ? keys.data : []).filter(
    (key) => key.purpose !== "ir"
  );

  return (
    <div className="space-y-6">
      <header>
        <h1>Keys</h1>
        <p className="hm-muted mt-1 text-sm">
          Purpose is renter or service. IR mint is not on this page.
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
              <th>Purpose</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {list.map((key) => (
              <tr key={key.id}>
                <td>{key.name ?? key.key_prefix}</td>
                <td className="hm-mono">{key.key_prefix}</td>
                <td>{key.purpose ?? "renter"}</td>
                <td>
                  {!key.revoked_at && controls?.can_mint_keys && (
                    <button
                      type="button"
                      className="hm-btn hm-btn-danger"
                      disabled={revokeKey.isPending}
                      onClick={() => revokeKey.mutate(key.id)}
                    >
                      Revoke
                    </button>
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
