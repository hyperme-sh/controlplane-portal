"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import {
  useSelectedAdminNetwork,
  useSelectedKeyScope,
} from "@/components/configured-scope-sync";
import { useTenant } from "@/lib/tenant-context";
import {
  useApiKeysList,
  useCreateApiKey,
  useRevokeApiKey,
  type RenterApiKey,
} from "@/hooks/use-api-keys";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { useEdgeQueryEnabled } from "@/hooks/use-query-enabled";

export function ApiKeysPage() {
  const { data: session } = useSession();
  const { tenantId } = useTenant();
  const scope = useSelectedKeyScope();
  return (
    <Keys
      key={JSON.stringify([
        session?.accountSubject ?? session?.user?.email,
        tenantId,
        scope,
      ])}
    />
  );
}

function Keys() {
  const enabled = useEdgeQueryEnabled();
  const keys = useApiKeysList();
  const create = useCreateApiKey();
  const revoke = useRevokeApiKey();
  const controls = usePortalControls();
  const network = useSelectedKeyScope() === "network";
  const attest = useSelectedAdminNetwork() === "s3r.ch";
  const renter = !network && Boolean(controls.data?.can_checkout);
  const service = attest || (!network && Boolean(controls.data?.org_admin));
  const [selected, setSelected] = useState<"renter" | "service">("renter");
  const purpose = renter && service ? selected : renter ? "renter" : "service";
  const [name, setName] = useState("");
  const [secret, setSecret] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [revoking, setRevoking] = useState<RenterApiKey | null>(null);
  const [notice, setNotice] = useState("");
  const list = keys.data ?? [];
  function dismiss() {
    setSecret("");
    setCopyStatus("");
    create.reset();
  }
  return (
    <div className="space-y-6">
      <h1>API keys</h1>
      {!enabled ? (
        <p>Select a scope to manage API keys.</p>
      ) : (
        <>
          {(renter || service) && (
            <section className="hm-panel">
              <h2>Create key</h2>
              <form
                className="space-y-3"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (create.isPending || secret) return;
                  setNotice("");
                  try {
                    const result = await create.mutateAsync({
                      name: name.trim() || null,
                      purpose,
                      scopes: attest ? ["oracles:attest"] : [],
                    });
                    setSecret(result?.api_key ?? "");
                    setName("");
                    if (!result?.api_key)
                      setNotice(
                        "The service returned no usable key. Check the list before creating another.",
                      );
                  } catch {
                    setNotice("Key creation failed. Try again.");
                  }
                }}
              >
                <label htmlFor="key-name">Name</label>
                <input
                  id="key-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <label htmlFor="key-purpose">Purpose</label>
                <select
                  id="key-purpose"
                  value={purpose}
                  onChange={(e) =>
                    setSelected(
                      e.target.value === "service" ? "service" : "renter",
                    )
                  }
                >
                  {renter && <option value="renter">Rental access</option>}
                  {service && (
                    <option value="service">
                      {attest ? "Network attestation" : "Service integration"}
                    </option>
                  )}
                </select>
                <p>
                  {attest
                    ? "Scope: submit attestations for s3r.ch."
                    : "Scope: current organization."}
                </p>
                <Button
                  type="submit"
                  disabled={create.isPending || Boolean(secret)}
                >
                  Create key
                </Button>
              </form>
              {secret && (
                <section aria-label="One-time API key">
                  <p>Copy this key before dismissing it.</p>
                  <code className="break-all">{secret}</code>
                  <Button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(secret);
                        setCopyStatus("Copied.");
                      } catch {
                        setCopyStatus(
                          "Copy unavailable. Select the key and copy it manually.",
                        );
                      }
                    }}
                  >
                    Copy key
                  </Button>
                  <Button onClick={dismiss}>Dismiss key</Button>
                  <span role="status">{copyStatus}</span>
                </section>
              )}
            </section>
          )}
          <section className="hm-panel">
            <h2>Keys</h2>
            {keys.isError ? (
              <p role="alert">
                Couldn’t load API keys.{" "}
                <button onClick={() => void keys.refetch()}>Retry</button>
              </p>
            ) : keys.isPending ? (
              <p role="status">Loading keys…</p>
            ) : list.length === 0 ? (
              <p>No API keys yet.</p>
            ) : (
              <ul>
                {list.map((k) => (
                  <li key={k.id} className="flex items-center gap-3">
                    <span>{k.name || "Unnamed key"}</span>
                    <code>{k.key_prefix}…</code>
                    <span>{k.purpose}</span>
                    {k.revoked_at ? (
                      "Revoked"
                    ) : (
                      <Button
                        variant="destructive"
                        onClick={() => {
                          setRevoking(k);
                          setNotice("");
                        }}
                      >
                        Revoke
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {revoking && (
              <div role="group" aria-label="Confirm revocation">
                <p>
                  Revoke {revoking.name || "unnamed key"} ({revoking.key_prefix}
                  …)? Applications using it will lose access.
                </p>
                <Button
                  disabled={revoke.isPending}
                  onClick={() => setRevoking(null)}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={revoke.isPending}
                  onClick={async () => {
                    try {
                      await revoke.mutateAsync(revoking.id);
                      setNotice("Key revoked.");
                      setRevoking(null);
                    } catch {
                      setNotice("Revocation failed. Try again.");
                    }
                  }}
                >
                  Confirm revocation
                </Button>
              </div>
            )}
          </section>
          <p role="status">{notice}</p>
        </>
      )}
    </div>
  );
}
