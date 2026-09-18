"use client";

import { useMemo, useState, type ReactNode } from "react";

import {
  BrandControls,
  BrandProvider,
  certifiedLabel,
  copyText,
  CopyId,
  useBrand,
  useOptionalBrand,
} from "@/app/dashboard/hypermesh/brand-axes";
import {
  canStartRenterCheckout,
  sessionRoleFromControls,
} from "@/app/dashboard/hypermesh/role";
import { useAccountMe } from "@/hooks/use-account-me";
import {
  useApiKeysList,
  useCreateApiKey,
  useRevokeApiKey,
} from "@/hooks/use-api-keys";
import { useGroupMembers } from "@/hooks/use-group-members";
import {
  useAddGroupMember,
  useCreateGroup,
  useRemoveGroupMember,
} from "@/hooks/use-group-mutations";
import { useGroupsList } from "@/hooks/use-groups";
import {
  useCreateHypermeshLease,
  useHypermeshHosts,
  useHypermeshLeases,
} from "@/hooks/use-hypermesh";
import { useIrReceipts, type IrReceipt } from "@/hooks/use-ir-receipts";
import { useOrganizationsList } from "@/hooks/use-organizations";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { useRoles } from "@/hooks/use-roles";
import { useCreateUser, useDeleteUser } from "@/hooks/use-user-mutations";
import { useUsersList } from "@/hooks/use-users";

const LIST = { limit: 50, offset: 0 } as const;
const CANONICAL = ["host", "renter", "billing", "ir", "ir_export"] as const;

function statusClass(state: string): string {
  if (state === "green" || state === "allow") return "hm-pass";
  if (state === "suspended" || state === "hold" || state === "red") return "hm-fail";
  return "hm-hold";
}

export function HypermeshPortal() {
  const existing = useOptionalBrand();
  if (existing) {
    return <PortalBody showBrand={false} />;
  }
  return (
    <BrandProvider>
      <PortalFrame>
        <PortalBody />
      </PortalFrame>
    </BrandProvider>
  );
}

function PortalFrame({ children }: { children: ReactNode }) {
  const { ground, reader } = useBrand();
  return (
    <div className="hm-instrument" data-ground={ground} data-reader={reader}>
      {children}
    </div>
  );
}

function PortalBody({ showBrand = true }: { showBrand?: boolean }) {
  const { reader } = useBrand();
  const human = reader === "human";
  const { data: controls, isLoading: controlsLoading } = usePortalControls();
  const sessionRole = sessionRoleFromControls(controls);
  const allowCheckout = canStartRenterCheckout(
    sessionRole,
    controls?.can_checkout
  );
  const { data: me } = useAccountMe();
  const { data: usersData } = useUsersList(LIST);
  const { data: groupsData } = useGroupsList(LIST);
  const { data: orgsData } = useOrganizationsList(LIST);
  const { data: rolesData } = useRoles();

  const users = usersData?.items ?? [];
  const groups = groupsData?.items ?? [];
  const orgs = orgsData?.items ?? [];

  const groupByCanon = useMemo(() => {
    const map: Record<string, (typeof groups)[number] | undefined> = {};
    for (const g of groups) {
      map[g.name.trim().toLowerCase()] = g;
    }
    return map;
  }, [groups]);

  const hostGroup = groupByCanon.host;
  const renterGroup = groupByCanon.renter;
  const billingGroup = groupByCanon.billing;
  const irGroup = groupByCanon.ir;
  const irExportGroup = groupByCanon.ir_export;

  const hostMembers = useGroupMembers(hostGroup?.id ?? null);
  const renterMembers = useGroupMembers(renterGroup?.id ?? null);
  const billingMembers = useGroupMembers(billingGroup?.id ?? null);
  const irMembers = useGroupMembers(irGroup?.id ?? null);
  const irExportMembers = useGroupMembers(irExportGroup?.id ?? null);

  const memberRows = useMemo(() => {
    const byUser = new Map<
      string,
      { email: string; name: string; groups: string[]; user_id: string }
    >();
    for (const u of users) {
      byUser.set(u.id, {
        user_id: u.id,
        email: u.email,
        name: `${u.first_name} ${u.last_name}`.trim(),
        groups: [],
      });
    }
    const packs = [
      hostMembers.data?.items ?? [],
      renterMembers.data?.items ?? [],
      billingMembers.data?.items ?? [],
      irMembers.data?.items ?? [],
      irExportMembers.data?.items ?? [],
    ];
    for (const items of packs) {
      for (const m of items) {
        const row = byUser.get(m.user_id) ?? {
          user_id: m.user_id,
          email: m.email,
          name: `${m.first_name} ${m.last_name}`.trim(),
          groups: [],
        };
        if (!row.groups.includes(m.group_name)) row.groups.push(m.group_name);
        byUser.set(m.user_id, row);
      }
    }
    return [...byUser.values()].sort((a, b) => a.email.localeCompare(b.email));
  }, [
    users,
    hostMembers.data,
    renterMembers.data,
    billingMembers.data,
    irMembers.data,
    irExportMembers.data,
  ]);

  const irDoorIds = useMemo(
    () => new Set((irMembers.data?.items ?? []).map((m) => m.user_id)),
    [irMembers.data]
  );
  const irExportIds = useMemo(
    () => new Set((irExportMembers.data?.items ?? []).map((m) => m.user_id)),
    [irExportMembers.data]
  );

  const hosts = useHypermeshHosts(Boolean(controls?.can_see_host_status));
  const leases = useHypermeshLeases(Boolean(controls?.can_see_leases));
  const keys = useApiKeysList();
  const createKey = useCreateApiKey();
  const revokeKey = useRevokeApiKey();
  const createUser = useCreateUser();
  const deleteUser = useDeleteUser();
  const addMember = useAddGroupMember();
  const removeMember = useRemoveGroupMember();
  const createGroup = useCreateGroup();
  const createLease = useCreateHypermeshLease();

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteFirst, setInviteFirst] = useState("");
  const [inviteLast, setInviteLast] = useState("");
  const [inviteGroup, setInviteGroup] = useState<string>("renter");
  const [assignUser, setAssignUser] = useState("");
  const [assignGroup, setAssignGroup] = useState("");
  const [keyName, setKeyName] = useState("");
  const [keyPurpose, setKeyPurpose] = useState<"renter" | "ir" | "service">("renter");
  const [leasePurpose, setLeasePurpose] = useState<"renter" | "ir">("renter");
  const [lastSecret, setLastSecret] = useState<string | null>(null);
  const [seedBusy, setSeedBusy] = useState(false);
  const receipts = useIrReceipts(Boolean(controls?.can_export_ir_receipts));

  const roleId = rolesData?.roles?.[0]?.id ?? "";

  async function seedCanonicalGroups() {
    if (!roleId) return;
    setSeedBusy(true);
    try {
      for (const name of CANONICAL) {
        if (!groupByCanon[name]) {
          await createGroup.mutateAsync({
            name,
            description: `${name} group`,
            role_id: roleId,
          });
        }
      }
    } finally {
      setSeedBusy(false);
    }
  }

  async function inviteMember() {
    const created = await createUser.mutateAsync({
      email: inviteEmail,
      first_name: inviteFirst,
      last_name: inviteLast,
    });
    const target = groupByCanon[inviteGroup];
    if (target) {
      await addMember.mutateAsync({ user_id: created.id, group_id: target.id });
    }
    setInviteEmail("");
    setInviteFirst("");
    setInviteLast("");
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="hm-signal text-xs uppercase tracking-widest">Hypermesh portal</p>
        <h1>Org and group controls</h1>
        <p className="hm-muted mt-1 text-sm">
          {human
            ? "Invite people. Assign host, renter, or billing. Agents use API keys. Checkout needs a paid lease."
            : "Org and group on the existing membership tree. Agents get keys. Checkout needs a paid lease."}
        </p>
        {showBrand ? <BrandControls /> : null}
      </header>

      {controlsLoading ? (
        <p className="hm-muted text-sm">Loading controls</p>
      ) : (
        <section className="hm-panel" aria-labelledby="hm-gates">
          <h2 id="hm-gates">Gates</h2>
          <table>
            <thead>
              <tr>
                <th>Control</th>
                <th>Allowed</th>
              </tr>
            </thead>
            <tbody>
              <GateRow label="Invite / remove members" ok={controls?.can_invite_members} />
              <GateRow label="Assign group" ok={controls?.can_assign_group} />
              <GateRow label="Mint / revoke API keys" ok={controls?.can_mint_keys} />
              <GateRow label="Start Checkout" ok={controls?.can_checkout} />
              <GateRow label="Host status" ok={controls?.can_see_host_status} />
              <GateRow label="Leases and usage" ok={controls?.can_see_leases} />
              <GateRow label="IR door use" ok={controls?.can_use_ir_door} />
              <GateRow label="Export receipts" ok={controls?.can_export_ir_receipts} />
            </tbody>
          </table>
          <p className="hm-muted mt-2 text-xs">
            Groups: {(controls?.groups ?? []).join(", ") || "none"}. Org admin:{" "}
            {controls?.org_admin ? "yes" : "no"}.
          </p>
        </section>
      )}

      <section className="hm-panel" aria-labelledby="hm-orgs">
        <h2 id="hm-orgs">Orgs</h2>
        {orgs.length === 0 ? (
          <p className="hm-muted text-sm">No organizations in this tenant.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Legal name</th>
                <th>Id</th>
              </tr>
            </thead>
            <tbody>
              {orgs.map((o) => (
                <tr key={o.id}>
                  <td>{o.legal_name}</td>
                  <td>
                    <CopyId value={o.id} label="org id" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="hm-panel" aria-labelledby="hm-groups">
        <h2 id="hm-groups">Groups</h2>
        <p className="hm-muted mb-2 text-sm">
          {human
            ? "host, renter, billing, ir, ir_export. Same org groups. ir and ir_export are separate grants."
            : "host, renter, billing, ir, ir_export. Same membership groups. ir ≠ ir_export."}
        </p>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Present</th>
            </tr>
          </thead>
          <tbody>
            {CANONICAL.map((name) => (
              <tr key={name}>
                <td>{name}</td>
                <td className={groupByCanon[name] ? "hm-pass" : "hm-hold"}>
                  {groupByCanon[name] ? "yes" : "missing"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {controls?.can_assign_group && (
          <div className="mt-3">
            <button
              type="button"
              className="hm-btn"
              disabled={seedBusy || !roleId}
              onClick={() => void seedCanonicalGroups()}
            >
              Create missing org groups
            </button>
          </div>
        )}
      </section>

      <section className="hm-panel" aria-labelledby="hm-members">
        <h2 id="hm-members">Members</h2>
        {memberRows.length === 0 ? (
          <p className="hm-muted text-sm">No members in this tenant.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Email</th>
                <th>Name</th>
                <th>Groups</th>
                {controls?.can_invite_members && <th>Remove</th>}
              </tr>
            </thead>
            <tbody>
              {memberRows.map((row) => (
                <tr key={row.user_id}>
                  <td>{row.email}</td>
                  <td>{row.name || "—"}</td>
                  <td>{row.groups.join(", ") || "—"}</td>
                  {controls?.can_invite_members && (
                    <td>
                      <button
                        type="button"
                        className="hm-btn hm-btn-danger"
                        disabled={deleteUser.isPending}
                        onClick={() => deleteUser.mutate(row.user_id)}
                      >
                        Remove
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {controls?.can_invite_members && (
          <form
            className="mt-4 grid gap-3 sm:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              void inviteMember();
            }}
          >
            <div>
              <label htmlFor="hm-invite-email">Email</label>
              <input
                id="hm-invite-email"
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="hm-invite-first">First</label>
              <input
                id="hm-invite-first"
                required
                value={inviteFirst}
                onChange={(e) => setInviteFirst(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="hm-invite-last">Last</label>
              <input
                id="hm-invite-last"
                required
                value={inviteLast}
                onChange={(e) => setInviteLast(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="hm-invite-group">Group</label>
              <select
                id="hm-invite-group"
                value={inviteGroup}
                onChange={(e) => setInviteGroup(e.target.value)}
              >
                {CANONICAL.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-4">
              <button type="submit" className="hm-btn" disabled={createUser.isPending}>
                Invite member
              </button>
            </div>
          </form>
        )}

        {controls?.can_assign_group && (
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="hm-assign-user">User</label>
              <select
                id="hm-assign-user"
                value={assignUser}
                onChange={(e) => setAssignUser(e.target.value)}
              >
                <option value="">Pick user</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.email}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="hm-assign-group">Group</label>
              <select
                id="hm-assign-group"
                value={assignGroup}
                onChange={(e) => setAssignGroup(e.target.value)}
              >
                <option value="">Pick group</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="hm-btn"
              disabled={!assignUser || !assignGroup || addMember.isPending}
              onClick={() =>
                addMember.mutate({ user_id: assignUser, group_id: assignGroup })
              }
            >
              Assign group
            </button>
            <button
              type="button"
              className="hm-btn hm-btn-danger"
              disabled={!assignUser || !assignGroup || removeMember.isPending}
              onClick={() =>
                removeMember.mutate({ user_id: assignUser, group_id: assignGroup })
              }
            >
              Unassign
            </button>
          </div>
        )}
      </section>

      {controls?.can_assign_group && (
        <section className="hm-panel" aria-labelledby="hm-ir-grants">
          <h2 id="hm-ir-grants">IR grants</h2>
          <p className="hm-muted mb-2 text-sm">
            {human
              ? "Org admin assigns who may use the classified door and who may export receipts. Separate grants. Same org groups."
              : "can_assign_group. ir grants can_use_ir_door. ir_export grants can_export_ir_receipts."}
          </p>
          {memberRows.length === 0 ? (
            <p className="hm-muted text-sm">No members in this tenant.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Email</th>
                  <th>{human ? "IR door" : "can_use_ir_door"}</th>
                  <th>{human ? "Export receipts" : "can_export_ir_receipts"}</th>
                </tr>
              </thead>
              <tbody>
                {memberRows.map((row) => {
                  const hasDoor = irDoorIds.has(row.user_id);
                  const hasExport = irExportIds.has(row.user_id);
                  return (
                    <tr key={row.user_id}>
                      <td>{row.email}</td>
                      <td>
                        <GrantCell
                          granted={hasDoor}
                          disabled={!irGroup || addMember.isPending || removeMember.isPending}
                          grantLabel="Grant IR door"
                          revokeLabel="Revoke IR door"
                          onGrant={() =>
                            irGroup &&
                            addMember.mutate({
                              user_id: row.user_id,
                              group_id: irGroup.id,
                            })
                          }
                          onRevoke={() =>
                            irGroup &&
                            removeMember.mutate({
                              user_id: row.user_id,
                              group_id: irGroup.id,
                            })
                          }
                        />
                      </td>
                      <td>
                        <GrantCell
                          granted={hasExport}
                          disabled={
                            !irExportGroup || addMember.isPending || removeMember.isPending
                          }
                          grantLabel="Grant export"
                          revokeLabel="Revoke export"
                          onGrant={() =>
                            irExportGroup &&
                            addMember.mutate({
                              user_id: row.user_id,
                              group_id: irExportGroup.id,
                            })
                          }
                          onRevoke={() =>
                            irExportGroup &&
                            removeMember.mutate({
                              user_id: row.user_id,
                              group_id: irExportGroup.id,
                            })
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {(!irGroup || !irExportGroup) && (
            <p className="hm-muted mt-2 text-xs">
              Create missing org groups to grant IR door or export receipts.
            </p>
          )}
        </section>
      )}

      {controls && (controls.can_mint_keys || controls.can_use_ir_door) && (
        <section className="hm-panel" aria-labelledby="hm-keys">
          <h2 id="hm-keys">API keys</h2>
          <p className="hm-muted mb-2 text-sm">
            Agent and script access. Secret shown once. Chat does not call this
            service. Purpose is a field on the paid ticket, not a login role.
          </p>
          <div className="mb-3 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="hm-key-name">Name</label>
              <input
                id="hm-key-name"
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="hm-key-purpose">Purpose</label>
              <select
                id="hm-key-purpose"
                value={
                  controls.can_mint_keys
                    ? keyPurpose
                    : "ir"
                }
                onChange={(e) => {
                  const next = e.target.value;
                  if (next === "ir" || next === "service" || next === "renter") {
                    setKeyPurpose(next);
                  }
                }}
              >
                {controls.can_mint_keys && <option value="renter">renter</option>}
                {controls.can_mint_keys && <option value="service">service</option>}
                {controls.can_use_ir_door && <option value="ir">ir</option>}
              </select>
            </div>
            <button
              type="button"
              className="hm-btn"
              disabled={createKey.isPending}
              onClick={async () => {
                const purpose =
                  controls.can_mint_keys ? keyPurpose : "ir";
                const res = await createKey.mutateAsync({
                  name: keyName || null,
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
            <p className="hm-mono mb-3 break-all text-xs">Copy now: {lastSecret}</p>
          )}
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
              {(Array.isArray(keys.data) ? keys.data : []).map((k) => (
                <tr key={k.id}>
                  <td>{k.name ?? k.key_prefix}</td>
                  <td className="hm-mono">{k.key_prefix}</td>
                  <td>{k.purpose ?? "renter"}</td>
                  <td>
                    {!k.revoked_at && (
                      <button
                        type="button"
                        className="hm-btn hm-btn-danger"
                        disabled={revokeKey.isPending}
                        onClick={() => revokeKey.mutate(k.id)}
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
      )}

      {controls?.can_see_host_status && (
        <section className="hm-panel" aria-labelledby="hm-hosts">
          <h2 id="hm-hosts">Host status</h2>
          {hosts.isLoading ? (
            <p className="hm-muted text-sm">Loading hosts</p>
          ) : (hosts.data ?? []).length === 0 ? (
            <p className="hm-muted text-sm">No hosts enrolled.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Serial</th>
                  <th>Class</th>
                  <th>{human ? "Certified" : "path_b_state"}</th>
                  <th>{human ? "Org" : "host_org_id"}</th>
                </tr>
              </thead>
              <tbody>
                {(hosts.data ?? []).map((h) => (
                  <tr key={h.id}>
                    <td className="hm-mono">{h.serial}</td>
                    <td>{h.class_id}</td>
                    <td className={statusClass(h.path_b_state)}>
                      {human ? certifiedLabel(h.path_b_state) : h.path_b_state}
                    </td>
                    <td>
                      <CopyId value={h.host_org_id} label="org id" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {allowCheckout && (
        <section className="hm-panel" aria-labelledby="hm-checkout">
          <h2 id="hm-checkout">Checkout</h2>
          <p className="hm-muted mb-2 text-sm">
            {human
              ? "Renter group. A key is not enough. There must be a paid lease."
              : "can_checkout. Key is not enough. Paid lease required."}
          </p>
          {controls.can_use_ir_door && (
            <div className="mb-3">
              <label htmlFor="hm-lease-purpose">Lease purpose</label>
              <select
                id="hm-lease-purpose"
                value={leasePurpose}
                onChange={(e) =>
                  setLeasePurpose(e.target.value === "ir" ? "ir" : "renter")
                }
              >
                <option value="renter">renter</option>
                <option value="ir">ir</option>
              </select>
            </div>
          )}
          <button
            type="button"
            className="hm-btn"
            disabled={createLease.isPending || !me?.id}
            onClick={() => {
              const origin = window.location.origin;
              createLease.mutate({
                kind: "p2_loaded_model",
                renter_user_id: me?.id as string,
                catalog_id: "llama-3.1-8b-q4",
                success_url: `${origin}/dashboard/hypermesh?paid=1`,
                cancel_url: `${origin}/dashboard/hypermesh?paid=0`,
                purpose: controls.can_use_ir_door ? leasePurpose : "renter",
              });
            }}
          >
            Start Checkout
          </button>
        </section>
      )}

      {(controls?.can_use_ir_door || controls?.can_export_ir_receipts) && (
        <section className="hm-panel" aria-labelledby="hm-ir-door">
          <h2 id="hm-ir-door">IR door</h2>
          <p className="hm-muted mb-2 text-sm">
            Opt-in classified door. Purpose ir on a paid ticket. Default Full
            Model chat does not classify. Receipt is who, why, what left,
            class, allow or hold, time. No prompt bodies.
          </p>
          {controls.can_use_ir_door && (
            <p className="hm-muted mb-3 text-xs hm-mono">
              POST /v1/ir/chat/completions on the Fyber router. Same grant:
              portal JWT or API key plus a paid active ticket.
            </p>
          )}
          {controls.can_export_ir_receipts && (
            <>
              {receipts.isLoading ? (
                <p className="hm-muted text-sm">Loading receipts</p>
              ) : (receipts.data ?? []).length === 0 ? (
                <p className="hm-muted text-sm">No receipts on this door.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>{human ? "Id" : "receipt_id"}</th>
                      <th>{human ? "Who" : "who"}</th>
                      <th>{human ? "Why" : "why"}</th>
                      <th>{human ? "What left" : "what_left"}</th>
                      <th>{human ? "Class" : "class"}</th>
                      <th>{human ? "Decision" : "decision"}</th>
                      <th>{human ? "Time" : "time"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(receipts.data ?? []).map((row) => (
                      <ReceiptRow key={row.receipt_id} row={row} />
                    ))}
                  </tbody>
                </table>
              )}
              <div className="mt-3 flex flex-wrap gap-3">
                <button
                  type="button"
                  className="hm-btn"
                  disabled={(receipts.data ?? []).length === 0}
                  onClick={() => exportReceipts(receipts.data ?? [])}
                >
                  Export receipts
                </button>
                {!human && (receipts.data ?? []).length > 0 && (
                  <button
                    type="button"
                    className="hm-btn"
                    onClick={() => void copyText(JSON.stringify(receipts.data ?? []))}
                  >
                    Copy as API
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {controls?.can_see_leases && (
        <section className="hm-panel" aria-labelledby="hm-leases">
          <h2 id="hm-leases">Leases and usage</h2>
          {leases.isLoading ? (
            <p className="hm-muted text-sm">Loading leases</p>
          ) : (leases.data ?? []).length === 0 ? (
            <p className="hm-muted text-sm">No leases.</p>
          ) : (
            <>
              <table>
                <thead>
                  <tr>
                    <th>{human ? "Id" : "id"}</th>
                    <th>{human ? "Status" : "status"}</th>
                    <th>{human ? "Kind" : "kind"}</th>
                    <th>{human ? "Purpose" : "purpose"}</th>
                    <th>{human ? "Gross cents" : "gross_cents"}</th>
                    <th>{human ? "Token count" : "token_count"}</th>
                  </tr>
                </thead>
                <tbody>
                  {(leases.data ?? []).map((l) => (
                    <tr key={l.id}>
                      <td>
                        <CopyId value={l.id} label="lease id" />
                      </td>
                      <td>{l.status}</td>
                      <td>{l.kind}</td>
                      <td>{l.purpose ?? "renter"}</td>
                      <td className="hm-mono">{l.gross_cents ?? "—"}</td>
                      <td className="hm-mono">{l.usage?.token_count ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!human && (
                <div className="mt-3">
                  <button
                    type="button"
                    className="hm-btn"
                    onClick={() => void copyText(JSON.stringify(leases.data ?? []))}
                  >
                    Copy as API
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

function GateRow({ label, ok }: { label: string; ok?: boolean }) {
  return (
    <tr>
      <td>{label}</td>
      <td className={ok ? "hm-pass" : "hm-fail"}>{ok ? "yes" : "no"}</td>
    </tr>
  );
}

function GrantCell({
  granted,
  disabled,
  grantLabel,
  revokeLabel,
  onGrant,
  onRevoke,
}: {
  granted: boolean;
  disabled: boolean;
  grantLabel: string;
  revokeLabel: string;
  onGrant: () => void;
  onRevoke: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className={granted ? "hm-pass" : "hm-fail"}>
        {granted ? "yes" : "no"}
      </span>
      {granted ? (
        <button
          type="button"
          className="hm-btn hm-btn-danger"
          disabled={disabled}
          onClick={onRevoke}
        >
          {revokeLabel}
        </button>
      ) : (
        <button type="button" className="hm-btn" disabled={disabled} onClick={onGrant}>
          {grantLabel}
        </button>
      )}
    </div>
  );
}

function ReceiptRow({ row }: { row: IrReceipt }) {
  const { reader } = useBrand();
  const human = reader === "human";
  return (
    <tr>
      <td>
        <CopyId value={row.receipt_id} label="receipt id" />
      </td>
      <td>{row.who}</td>
      <td>{row.why}</td>
      <td>{row.what_left}</td>
      <td>{row.class}</td>
      <td className={statusClass(row.decision)}>
        {human
          ? row.decision === "allow"
            ? "Allow"
            : "Hold"
          : row.decision}
      </td>
      <td className="hm-mono text-xs">{row.time}</td>
    </tr>
  );
}

function exportReceipts(rows: IrReceipt[]) {
  const blob = new Blob([JSON.stringify({ receipts: rows }, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "ir-receipts.json";
  a.click();
  URL.revokeObjectURL(url);
}
