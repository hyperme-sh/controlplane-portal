"use client";

import {
  columnVisibilityFeature,
  flexRender,
  rowPaginationFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
  type PaginationState,
} from "@tanstack/react-table";
import { useCallback, useMemo, useState } from "react";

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
import { useCreateGroup } from "@/hooks/use-group-mutations";
import { useCreateUser } from "@/hooks/use-user-mutations";
import { useRoles } from "@/hooks/use-roles";
import { useUsersList } from "@/hooks/use-users";
import type { components } from "@/lib/schema/spanopticon-api";

type UserRow = components["schemas"]["user__UserResponse"];

const features = tableFeatures({ columnVisibilityFeature, rowPaginationFeature });

export function UsersPage() {
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 10,
  });
  const [userOpen, setUserOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);

  const limit = pagination.pageSize;
  const offset = pagination.pageIndex * pagination.pageSize;

  const { data, isLoading, isFetching } = useUsersList({
    limit,
    offset,
    q: debouncedQ || undefined,
  });

  const { data: rolesData, isError: rolesUnavailable } = useRoles();
  const groupCreationAvailable = Boolean(rolesData?.roles?.length) && !rolesUnavailable;
  const createUser = useCreateUser();
  const createGroup = useCreateGroup();

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / limit));

  const columns = useMemo<ColumnDef<typeof features, UserRow>[]>(
    () => [
      { accessorKey: "email", header: "Email" },
      {
        id: "name",
        header: "Name",
        cell: ({ row }) =>
          `${row.original.first_name} ${row.original.last_name}`.trim(),
      },
      {
        accessorKey: "is_active",
        header: "Active",
        cell: ({ getValue }) => (getValue() ? "Yes" : "No"),
      },
    ],
    []
  );

  const table = useTable({
    features,
    data: items,
    columns,
    pageCount,
    state: { pagination },
    onPaginationChange: setPagination,
    manualPagination: true,
  });

  const onSearch = useCallback(() => {
    setDebouncedQ(q.trim());
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }, [q]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Users &amp; groups</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            User-service (paginated). Create users and groups for this tenant.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => setGroupOpen(true)} disabled={!groupCreationAvailable} title={!groupCreationAvailable ? "Group creation requires available role choices" : undefined}>
            New group
          </Button>
          <Button type="button" onClick={() => setUserOpen(true)}>
            New user
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Directory</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Input
              placeholder="Search email or name"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && onSearch()}
              className="max-w-sm"
            />
            <Button type="button" variant="secondary" onClick={onSearch}>
              Search
            </Button>
            {isFetching && (
              <span className="text-sm text-muted-foreground">Refreshing…</span>
            )}
          </div>

          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id}>
                    {hg.headers.map((h) => (
                      <th
                        key={h.id}
                        className="px-3 py-2 text-left font-medium"
                      >
                        {h.isPlaceholder
                          ? null
                          : flexRender(h.column.columnDef.header, h.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td
                      colSpan={columns.length}
                      className="px-3 py-8 text-center text-muted-foreground"
                    >
                      Loading…
                    </td>
                  </tr>
                ) : table.getRowModel().rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={columns.length}
                      className="px-3 py-8 text-center text-muted-foreground"
                    >
                      No users
                    </td>
                  </tr>
                ) : (
                  table.getRowModel().rows.map((row) => (
                    <tr key={row.id} className="border-t">
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-3 py-2">
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext()
                          )}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              {total} total · page {pagination.pageIndex + 1} of {pageCount}
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pagination.pageIndex <= 0}
                onClick={() =>
                  setPagination((p) => ({
                    ...p,
                    pageIndex: Math.max(0, p.pageIndex - 1),
                  }))
                }
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pagination.pageIndex >= pageCount - 1}
                onClick={() =>
                  setPagination((p) => ({
                    ...p,
                    pageIndex: Math.min(pageCount - 1, p.pageIndex + 1),
                  }))
                }
              >
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {userOpen && (
        <UserModal
          title="Create user"
          onClose={() => setUserOpen(false)}
          onSubmit={async (v) => {
            await createUser.mutateAsync(v);
            setUserOpen(false);
          }}
          pending={createUser.isPending}
        />
      )}
      {groupOpen && groupCreationAvailable && (
        <GroupModal
          title="Create group"
          roles={rolesData?.roles ?? []}
          onClose={() => setGroupOpen(false)}
          onSubmit={async (v) => {
            await createGroup.mutateAsync(v);
            setGroupOpen(false);
          }}
          pending={createGroup.isPending}
        />
      )}
    </div>
  );
}

function UserModal({
  title,
  onClose,
  onSubmit,
  pending,
}: {
  title: string;
  onClose: () => void;
  onSubmit: (v: {
    email: string;
    first_name: string;
    last_name: string;
  }) => Promise<void>;
  pending: boolean;
}) {
  const [email, setEmail] = useState("");
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");

  return (
    <ModalShell title={title} onClose={onClose}>
      <div className="space-y-3">
        <div>
          <Label htmlFor="u-email">Email</Label>
          <Input
            id="u-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div>
          <Label htmlFor="u-first">First name</Label>
          <Input
            id="u-first"
            value={first}
            onChange={(e) => setFirst(e.target.value)}
            required
          />
        </div>
        <div>
          <Label htmlFor="u-last">Last name</Label>
          <Input
            id="u-last"
            value={last}
            onChange={(e) => setLast(e.target.value)}
            required
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={pending}
            onClick={() => onSubmit({ email, first_name: first, last_name: last })}
          >
            Create
          </Button>
        </div>
      </div>
    </ModalShell>
  );
}

type RoleDto = import("@/lib/schema/legacy-monolith-api").components["schemas"]["RoleDto"];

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
          <Label htmlFor="users-role">Role</Label>
          <Select
            value={roleId}
            onValueChange={(v) => {
              if (v) setRoleId(v);
            }}
          >
            <SelectTrigger id="users-role">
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
            disabled={pending || !roleId}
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
