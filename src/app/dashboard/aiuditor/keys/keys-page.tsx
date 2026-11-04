"use client";

import { useState } from "react";

import {
  useApiKeysList,
  useCreateApiKey,
  useRevokeApiKey,
} from "@/hooks/use-api-keys";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function AiuditorKeysPage() {
  const { data: controls } = usePortalControls();
  const keys = useApiKeysList();
  const createKey = useCreateApiKey();
  const revokeKey = useRevokeApiKey();
  const [name, setName] = useState("");
  const [lastSecret, setLastSecret] = useState<string | null>(null);
  const canMint = Boolean(controls?.can_mint_keys && controls?.can_use_ir_door);
  const list = (Array.isArray(keys.data) ? keys.data : []).filter(
    (key) => key.purpose === "ir"
  );

  return (
    <div className="space-y-6">
      <header>
        <h1>IR keys</h1>
        <p className="hm-muted mt-1 text-sm">
          IR purpose keys for the AIuditor door. Marketplace renter and service
          keys stay on Hypermesh.
        </p>
      </header>
      {canMint && (
        <section className="hm-panel">
          <h2>Mint IR key</h2>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="hm-aiuditor-key-name">Name</label>
              <input
                id="hm-aiuditor-key-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="hm-btn"
              disabled={createKey.isPending}
              onClick={async () => {
                const res = await createKey.mutateAsync({
                  name: name || null,
                  purpose: "ir",
                });
                const raw = res as {
                  api_key?: string;
                  secret_plaintext?: string;
                };
                setLastSecret(raw.api_key ?? raw.secret_plaintext ?? null);
              }}
            >
              Mint IR key
            </button>
          </div>
          {lastSecret && (
            <p className="hm-mono mb-3 mt-3 break-all text-xs">
              Copy now: {lastSecret}
            </p>
          )}
        </section>
      )}
      {!controls?.can_use_ir_door && (
        <p className="hm-muted text-sm">IR keys need an IR grant.</p>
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
                <td>{key.purpose ?? "ir"}</td>
                <td>
                  {!key.revoked_at && canMint && (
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
