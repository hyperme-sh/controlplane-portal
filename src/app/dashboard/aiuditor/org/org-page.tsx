"use client";

import { portalFetchStatus } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";
import { useState } from "react";

import { isStandingOrgGroup } from "@/app/dashboard/aiuditor/org/standing-groups";
import { useGroupMembers } from "@/hooks/use-group-members";
import { useAddGroupMember, useRemoveGroupMember } from "@/hooks/use-group-mutations";
import { useGroupsList } from "@/hooks/use-groups";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { useCreateUser, useDeleteUser } from "@/hooks/use-user-mutations";
import { useUsersList } from "@/hooks/use-users";

const LIST = { limit: 50, offset: 0 } as const;

export function AiuditorOrgPage() {
  const { data: controls } = usePortalControls();
  const { tenantId } = useTenant();
  const canInvite = Boolean(controls?.can_invite_members);
  const canAssign = Boolean(controls?.can_assign_group);
  const users = useUsersList(LIST);
  const groups = useGroupsList(LIST);
  const createUser = useCreateUser();
  const deleteUser = useDeleteUser();
  const addMember = useAddGroupMember();
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [assignUserId, setAssignUserId] = useState("");
  const [assignGroupId, setAssignGroupId] = useState("");
  const members = users.data?.items ?? [];
  const standing = (groups.data?.items ?? []).filter((group) =>
    isStandingOrgGroup(group.name)
  );

  return (
    <div className="space-y-6">
      <header>
        <h1>Org</h1>
        <p className="hm-muted mt-1 text-sm">
          Invite and assign on the existing Spanopticon org and groups. Host,
          renter, billing, ir, ir_export. Not a Hypermesh team.
        </p>
      </header>
      {!canInvite && !canAssign && (
        <p className="hm-muted text-sm">
          Invite and assign need an org admin grant.
        </p>
      )}
      {canInvite && (
        <section className="hm-panel" aria-labelledby="hm-aiuditor-invite">
          <h2 id="hm-aiuditor-invite">Invite member</h2>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="hm-aiuditor-invite-email">Email</label>
              <input
                id="hm-aiuditor-invite-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="hm-aiuditor-invite-first">First name</label>
              <input
                id="hm-aiuditor-invite-first"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="hm-aiuditor-invite-last">Last name</label>
              <input
                id="hm-aiuditor-invite-last"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="hm-btn"
              disabled={createUser.isPending || !email || !firstName || !lastName}
              onClick={async () => {
                await createUser.mutateAsync({
                  email,
                  first_name: firstName,
                  last_name: lastName,
                });
                setEmail("");
                setFirstName("");
                setLastName("");
              }}
            >
              Invite member
            </button>
          </div>
        </section>
      )}
      <section className="hm-panel" aria-labelledby="hm-aiuditor-members">
        <h2 id="hm-aiuditor-members">Members</h2>
        {users.isError ? (
          <DirectoryReadError label="members" error={users.error} />
        ) : users.isPending ? (
          <p className="hm-muted text-sm">Loading members</p>
        ) : members.length === 0 ? (
          <p>No members in this tenant.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Email</th>
                <th>Name</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {members.map((user) => (
                <tr key={user.id}>
                  <td>{user.email}</td>
                  <td>
                    {user.first_name} {user.last_name}
                  </td>
                  <td>
                    {controls?.org_admin && canInvite && tenantId && (
                      <button
                        type="button"
                        className="hm-btn hm-btn-danger"
                        disabled={deleteUser.isPending}
                        onClick={() => {
                          if (window.confirm(`Deactivate ${user.email} in tenant ${tenantId}?`)) {
                            deleteUser.mutate(user.id);
                          }
                        }}
                      >
                        Deactivate tenant user
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="hm-panel" aria-labelledby="hm-aiuditor-groups">
        <h2 id="hm-aiuditor-groups">Groups</h2>
        <p className="hm-muted mb-2 text-sm">
          Standing groups only. Assign does not create a new group.
        </p>
        {groups.isError ? (
          <DirectoryReadError label="groups" error={groups.error} />
        ) : groups.isPending ? (
          <p className="hm-muted text-sm">Loading groups</p>
        ) : standing.length === 0 ? (
          <p className="hm-muted text-sm">No standing groups in this tenant.</p>
        ) : (
          <div className="space-y-4">
            {standing.map((group) => (
              <StandingGroupRow key={group.id} groupId={group.id} name={group.name} />
            ))}
          </div>
        )}
        {canAssign && users.isSuccess && groups.isSuccess && standing.length > 0 && (
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="hm-aiuditor-assign-user">Member</label>
              <select
                id="hm-aiuditor-assign-user"
                value={assignUserId}
                onChange={(e) => setAssignUserId(e.target.value)}
              >
                <option value="">Select member</option>
                {members.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.email}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="hm-aiuditor-assign-group">Group</label>
              <select
                id="hm-aiuditor-assign-group"
                value={assignGroupId}
                onChange={(e) => setAssignGroupId(e.target.value)}
              >
                <option value="">Select group</option>
                {standing.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="hm-btn"
              disabled={addMember.isPending || !assignUserId || !assignGroupId}
              onClick={() =>
                addMember.mutate({
                  user_id: assignUserId,
                  group_id: assignGroupId,
                })
              }
            >
              Assign group
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function StandingGroupRow({
  groupId,
  name,
}: {
  groupId: string;
  name: string;
}) {
  const members = useGroupMembers(groupId);
  const removeMember = useRemoveGroupMember();
  const { data: controls } = usePortalControls();
  const rows = members.data?.items ?? [];
  return (
    <div>
      <p className="hm-mono text-sm">{name}</p>
      {members.isError ? (
          <DirectoryReadError label="group members" error={members.error} />
        ) : members.isPending ? (
        <p className="hm-muted text-sm">Loading</p>
      ) : rows.length === 0 ? (
        <p className="hm-muted text-sm">No members</p>
      ) : (
        <ul className="hm-plain">
          {rows.map((row) => (
            <li key={`${row.user_id}-${row.group_id}`}>
              {row.email}
              {controls?.can_assign_group && (
                <>
                  {" "}
                  <button
                    type="button"
                    className="hm-btn hm-btn-danger"
                    disabled={removeMember.isPending}
                    onClick={() => {
                      if (!window.confirm(`Remove ${row.email} from the ${name} group?`)) return;
                      removeMember.mutate({
                        user_id: row.user_id,
                        group_id: groupId,
                      });
                    }}
                  >
                    Remove from group
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}


function DirectoryReadError({ label, error }: { label: string; error: unknown }) {
  return (
    <p role="alert">
      {portalFetchStatus(error) === 403
        ? `You don’t have permission to view ${label} in this scope.`
        : `Couldn’t load ${label}. Try again later.`}
    </p>
  );
}
