"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAddGroupMember, useCreateGroup } from "@/hooks/use-group-mutations";
import { useGroupsList } from "@/hooks/use-groups";
import {
  useLinkOrganizationIdp,
  useOrganizationIdpLinks,
  useUnlinkOrganizationIdp,
} from "@/hooks/use-organization-idp-links";
import {
  useCreateOrganization,
  useOrganizationsList,
} from "@/hooks/use-organizations";
import { useRoles } from "@/hooks/use-roles";
import { useUsersList } from "@/hooks/use-users";
import type { components } from "@/lib/schema/spanopticon-api";

type GroupRow = components["schemas"]["user__GroupResponse"];
type RoleDto = import("@/lib/schema/legacy-monolith-api").components["schemas"]["RoleDto"];

const LIST_PARAMS = { limit: 50, offset: 0 } as const;

export function GroupsPage() {
  const [groupOpen, setGroupOpen] = useState(false);
  const [orgOpen, setOrgOpen] = useState(false);

  const { data: groupsData, isLoading: groupsLoading } =
    useGroupsList(LIST_PARAMS);
  const { data: orgsData, isLoading: orgsLoading } =
    useOrganizationsList(LIST_PARAMS);
  const { data: usersData } = useUsersList(LIST_PARAMS);
  const { data: rolesData, isError: rolesUnavailable } = useRoles();
  const groupCreationAvailable = Boolean(rolesData?.roles?.length) && !rolesUnavailable;

  const createGroup = useCreateGroup();
  const createOrg = useCreateOrganization();
  const addMember = useAddGroupMember();

  const groups = groupsData?.items ?? [];
  const orgs = orgsData?.items ?? [];
  const users = usersData?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Groups &amp; organizations</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Tenant-scoped directory on user-service. An organization owner can
            link the identity-provider org on this sign-in.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => setOrgOpen(true)}>
            New organization
          </Button>
          <Button type="button" onClick={() => setGroupOpen(true)} disabled={!groupCreationAvailable} title={!groupCreationAvailable ? "Group creation requires available role choices" : undefined}>
            New group
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Groups</CardTitle>
        </CardHeader>
        <CardContent>
          {groupsLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : groups.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No groups for this tenant yet.
            </p>
          ) : (
            <DirectoryTable
              columns={["Name", "Description", "Id"]}
              rows={groups.map((g) => [
                g.name,
                g.description ?? "—",
                g.id,
              ])}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Organizations</CardTitle>
        </CardHeader>
        <CardContent>
          {orgsLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : orgs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No organizations for this tenant yet.
            </p>
          ) : (
            <DirectoryTable
              columns={["Legal name", "Id"]}
              rows={orgs.map((o) => [o.legal_name, o.id])}
            />
          )}
        </CardContent>
      </Card>

      <OrganizationIdpCard orgs={orgs} />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Add group member</CardTitle>
        </CardHeader>
        <CardContent>
          <AddMemberForm
            users={users}
            groups={groups}
            pending={addMember.isPending}
            onSubmit={async (v) => {
              await addMember.mutateAsync(v);
            }}
          />
        </CardContent>
      </Card>

      {groupOpen && groupCreationAvailable && (
        <GroupModal
          title="Create group"
          roles={rolesData?.roles ?? []}
          onClose={() => setGroupOpen(false)}
          pending={createGroup.isPending}
          onSubmit={async (v) => {
            await createGroup.mutateAsync(v);
            setGroupOpen(false);
          }}
        />
      )}
      {orgOpen && (
        <OrgModal
          title="Create organization"
          onClose={() => setOrgOpen(false)}
          pending={createOrg.isPending}
          onSubmit={async (v) => {
            await createOrg.mutateAsync(v);
            setOrgOpen(false);
          }}
        />
      )}
    </div>
  );
}

function OrganizationIdpCard({
  orgs,
}: {
  orgs: { id: string; legal_name: string }[];
}) {
  const [orgId, setOrgId] = useState("");
  const [provider, setProvider] = useState("microsoft");
  const [externalKey, setExternalKey] = useState("");
  const links = useOrganizationIdpLinks(orgId || null);
  const linkIdp = useLinkOrganizationIdp();
  const unlinkIdp = useUnlinkOrganizationIdp();

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Identity provider</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Link the organization on this sign-in. Microsoft requires a Global
          Administrator of that tenant. A personal account cannot be linked.
        </p>
        {orgs.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Create an organization before linking an identity provider.
          </p>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-48 space-y-1">
              <Label htmlFor="groups-enterprise">Enterprise</Label>
              <Select
                value={orgId}
                onValueChange={(value) => {
                  if (value) setOrgId(value);
                }}
              >
                <SelectTrigger id="groups-enterprise" aria-label="Enterprise">
                  <SelectValue placeholder="Pick an organization" />
                </SelectTrigger>
                <SelectContent>
                  {orgs.map((org) => (
                    <SelectItem key={org.id} value={org.id}>
                      {org.legal_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-40 space-y-1">
              <Label htmlFor="groups-provider">Provider</Label>
              <Select
                value={provider}
                onValueChange={(value) => {
                  if (value) setProvider(value);
                }}
              >
                <SelectTrigger id="groups-provider" aria-label="Provider">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="microsoft">Microsoft</SelectItem>
                  <SelectItem value="google">Google</SelectItem>
                  <SelectItem value="github">GitHub</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-56 space-y-1">
              <Label htmlFor="idp-external-key">Organization key</Label>
              <Input
                id="idp-external-key"
                value={externalKey}
                onChange={(event) => setExternalKey(event.target.value)}
                placeholder="Tenant, domain, or GitHub org"
              />
            </div>
            <Button
              type="button"
              disabled={linkIdp.isPending || !orgId || !externalKey.trim()}
              onClick={() =>
                linkIdp.mutate(
                  {
                    organizationId: orgId,
                    provider,
                    externalKey: externalKey.trim(),
                  },
                  { onSuccess: () => setExternalKey("") }
                )
              }
            >
              Link
            </Button>
          </div>
        )}
        {orgId && links.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading links…</p>
        ) : null}
        {orgId && links.isError ? (
          <p className="text-sm text-destructive">
            {(links.error as Error).message}
          </p>
        ) : null}
        {links.data?.items.map((item) => (
          <div key={item.id} className="flex items-center justify-between gap-3 text-sm">
            <span>
              {item.provider} {item.external_key}
            </span>
            <Button
              type="button"
              variant="outline"
              disabled={unlinkIdp.isPending}
              onClick={() =>
                unlinkIdp.mutate({ organizationId: orgId, linkId: item.id })
              }
            >
              Unlink
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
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

function AddMemberForm({
  users,
  groups,
  pending,
  onSubmit,
}: {
  users: { id: string; email: string; first_name: string; last_name: string }[];
  groups: GroupRow[];
  pending: boolean;
  onSubmit: (v: { user_id: string; group_id: string }) => Promise<void>;
}) {
  const [userId, setUserId] = useState("");
  const [groupId, setGroupId] = useState("");

  if (users.length === 0 || groups.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Add a user and a group in this tenant before assigning membership.
      </p>
    );
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-48 space-y-1">
        <Label htmlFor="groups-user">User</Label>
        <Select
          value={userId}
          onValueChange={(v) => {
            if (v) setUserId(v);
          }}
        >
          <SelectTrigger id="groups-user">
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
        <Label htmlFor="groups-group">Group</Label>
        <Select
          value={groupId}
          onValueChange={(v) => {
            if (v) setGroupId(v);
          }}
        >
          <SelectTrigger id="groups-group">
            <SelectValue placeholder="Pick a group" />
          </SelectTrigger>
          <SelectContent>
            {groups.map((g) => (
              <SelectItem key={g.id} value={g.id}>
                {g.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button
        type="button"
        disabled={pending || !userId || !groupId}
        onClick={() => onSubmit({ user_id: userId, group_id: groupId })}
      >
        Add member
      </Button>
    </div>
  );
}

function GroupModal({
  title,
  roles,
  onClose,
  onSubmit,
  pending,
}: {
  title: string;
  roles: RoleDto[];
  onClose: () => void;
  onSubmit: (v: {
    name: string;
    description?: string | null;
    role_id: string;
  }) => Promise<void>;
  pending: boolean;
}) {
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [roleId, setRoleId] = useState(roles[0]?.id ?? "");

  return (
    <ModalShell title={title} onClose={onClose}>
      <div className="space-y-3">
        <div>
          <Label htmlFor="g-name">Name</Label>
          <Input
            id="g-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>
        <div>
          <Label htmlFor="g-desc">Description</Label>
          <Input
            id="g-desc"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="groups-role">Role</Label>
          <Select
            value={roleId}
            onValueChange={(v) => {
              if (v) setRoleId(v);
            }}
          >
            <SelectTrigger id="groups-role">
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
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={pending || !roleId || !name.trim()}
            onClick={() =>
              onSubmit({
                name,
                description: desc || null,
                role_id: roleId,
              })
            }
          >
            Create
          </Button>
        </div>
      </div>
    </ModalShell>
  );
}

function OrgModal({
  title,
  onClose,
  onSubmit,
  pending,
}: {
  title: string;
  onClose: () => void;
  onSubmit: (v: { legal_name: string }) => Promise<void>;
  pending: boolean;
}) {
  const [legalName, setLegalName] = useState("");

  return (
    <ModalShell title={title} onClose={onClose}>
      <div className="space-y-3">
        <div>
          <Label htmlFor="o-legal">Legal name</Label>
          <Input
            id="o-legal"
            value={legalName}
            onChange={(e) => setLegalName(e.target.value)}
            required
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={pending || !legalName.trim()}
            onClick={() => onSubmit({ legal_name: legalName.trim() })}
          >
            Create
          </Button>
        </div>
      </div>
    </ModalShell>
  );
}

function ModalShell({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal
    >
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">{title}</CardTitle>
          <Button variant="ghost" size="sm" onClick={onClose}>
            ✕
          </Button>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </div>
  );
}
