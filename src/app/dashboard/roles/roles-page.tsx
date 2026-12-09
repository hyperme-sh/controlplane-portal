"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAssignUserRole, useRemoveUserRole } from "@/hooks/use-role-mutations";
import { useRoles } from "@/hooks/use-roles";
import { useUsersList } from "@/hooks/use-users";
import type { components } from "@/lib/schema/spanopticon-api";

type RoleDto = import("@/lib/schema/legacy-monolith-api").components["schemas"]["RoleDto"];
type UserRow = components["schemas"]["user__UserResponse"];

const LIST_PARAMS = { limit: 50, offset: 0 } as const;

function roleLabel(
  roleId: string | null | undefined,
  roles: RoleDto[]
): string {
  if (!roleId) return "—";
  return roles.find((r) => r.id === roleId)?.name ?? roleId;
}

export function RolesPage() {
  const { data: rolesData, isLoading: rolesLoading } = useRoles();
  const { data: usersData, isLoading: usersLoading } = useUsersList(LIST_PARAMS);
  const assignRole = useAssignUserRole();
  const removeRole = useRemoveUserRole();

  const roles = rolesData?.roles ?? [];
  const users = usersData?.items ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Roles</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Tenant roles from the control-plane edge. Assign or unassign a role on a
          user-service user for the current tenant.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Roles in this tenant</CardTitle>
        </CardHeader>
        <CardContent>
          {rolesLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : roles.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No roles for this tenant yet.
            </p>
          ) : (
            <DirectoryTable
              columns={["Name", "Description", "Id"]}
              rows={roles.map((r) => [
                r.name,
                r.description ?? "—",
                r.id,
              ])}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">User assignments</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {usersLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : users.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No users for this tenant yet.
            </p>
          ) : (
            <DirectoryTable
              columns={["Email", "Role", "Id"]}
              rows={users.map((u) => [
                u.email,
                roleLabel(u.role_id, roles),
                u.id,
              ])}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Assign or unassign</CardTitle>
        </CardHeader>
        <CardContent>
          <AssignForm
            users={users}
            roles={roles}
            assignPending={assignRole.isPending}
            removePending={removeRole.isPending}
            onAssign={async (v) => {
              await assignRole.mutateAsync(v);
            }}
            onUnassign={async (v) => {
              await removeRole.mutateAsync(v);
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function DirectoryTable({
  columns,
  rows,
}: {
  columns: string[];
  rows: string[][];
}) {
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50">
          <tr>
            {columns.map((c) => (
              <th key={c} className="px-3 py-2 text-left font-medium">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row[row.length - 1] ?? i} className="border-t">
              {row.map((cell, j) => (
                <td
                  key={`${i}-${j}`}
                  className={
                    j === row.length - 1
                      ? "px-3 py-2 font-mono text-xs text-muted-foreground"
                      : "px-3 py-2"
                  }
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AssignForm({
  users,
  roles,
  assignPending,
  removePending,
  onAssign,
  onUnassign,
}: {
  users: UserRow[];
  roles: RoleDto[];
  assignPending: boolean;
  removePending: boolean;
  onAssign: (v: { user_id: string; role_id: string }) => Promise<void>;
  onUnassign: (v: { user_id: string; role_id: string }) => Promise<void>;
}) {
  const [userId, setUserId] = useState("");
  const [roleId, setRoleId] = useState("");

  const selected = useMemo(
    () => users.find((u) => u.id === userId),
    [users, userId]
  );
  const selectedRoleId = selected?.role_id ?? null;

  if (users.length === 0 || roles.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Add a user and a role in this tenant before assigning.
      </p>
    );
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-48 space-y-1">
        <Label htmlFor="roles-user">User</Label>
        <Select
          value={userId}
          onValueChange={(v) => {
            if (v) setUserId(v);
          }}
        >
          <SelectTrigger id="roles-user">
            <SelectValue placeholder="Pick a user" />
          </SelectTrigger>
          <SelectContent>
            {users.map((u) => (
              <SelectItem key={u.id} value={u.id}>
                {u.email}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="min-w-48 space-y-1">
        <Label htmlFor="roles-role">Role</Label>
        <Select
          value={roleId}
          onValueChange={(v) => {
            if (v) setRoleId(v);
          }}
        >
          <SelectTrigger id="roles-role">
            <SelectValue placeholder="Pick a role" />
          </SelectTrigger>
          <SelectContent>
            {roles.map((r) => (
              <SelectItem key={r.id} value={r.id}>
                {r.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button
        type="button"
        disabled={assignPending || !userId || !roleId}
        onClick={() => onAssign({ user_id: userId, role_id: roleId })}
      >
        Assign
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={removePending || !userId || !selectedRoleId}
        onClick={() =>
          selectedRoleId
            ? onUnassign({ user_id: userId, role_id: selectedRoleId })
            : Promise.resolve()
        }
      >
        Unassign
      </Button>
    </div>
  );
}
