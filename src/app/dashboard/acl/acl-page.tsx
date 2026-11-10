"use client";

import { useState } from "react";

import { SociaclBuilder } from "@/app/dashboard/acl/sociacl-builder";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useAclPolicies,
  useCreateAclPolicy,
  useSociaclShares,
} from "@/hooks/use-acl";
import { useGroupsList } from "@/hooks/use-groups";
import { useUsersList } from "@/hooks/use-users";
import type { components } from "@/lib/schema/legacy-monolith-api";
import { predicateSummary } from "@/lib/sociacl-helpers";

type PolicyRow = components["schemas"]["PolicyRowResponse"];

const LIST_PARAMS = { limit: 50, offset: 0 } as const;

export function AclPage() {
  const { data: policies, isLoading: policiesLoading } = useAclPolicies();
  const { data: shares, isLoading: sharesLoading } = useSociaclShares();
  const { data: usersData } = useUsersList(LIST_PARAMS);
  const { data: groupsData } = useGroupsList(LIST_PARAMS);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-semibold">ACL &amp; SociACL</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Multi-step SociACL builder on acl-service share, list, and evaluate
          APIs. Casbin rows stay available for RBAC/ABAC. Distance and vouch
          remain advisory; share tokens are hashed server-side.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">SociACL shares</CardTitle>
        </CardHeader>
        <CardContent>
          {sharesLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : !shares?.length ? (
            <p className="text-sm text-muted-foreground">
              No SociACL shares for this tenant yet. Use the builder to compose
              who, what, and constraints, then create and evaluate a share.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-3 py-2 text-left">Prefix</th>
                    <th className="px-3 py-2 text-left">Resource</th>
                    <th className="px-3 py-2 text-left">Mode</th>
                    <th className="px-3 py-2 text-left">Active</th>
                    <th className="px-3 py-2 text-left">Constraints</th>
                  </tr>
                </thead>
                <tbody>
                  {shares.map((s) => (
                    <tr key={s.share_id} className="border-t">
                      <td className="px-3 py-2 font-mono text-xs">
                        {s.token_prefix}
                      </td>
                      <td className="px-3 py-2">{s.resource_kind}</td>
                      <td className="px-3 py-2">{s.mode}</td>
                      <td className="px-3 py-2">{s.active ? "yes" : "no"}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">
                        {predicateSummary(s.predicate)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <SociaclBuilder
        users={usersData?.items ?? []}
        groups={groupsData?.items ?? []}
      />

      <CasbinPoliciesCard
        policies={(policies as PolicyRow[] | undefined) ?? []}
        loading={policiesLoading}
      />
    </div>
  );
}

function CasbinPoliciesCard({
  policies,
  loading,
}: {
  policies: PolicyRow[];
  loading: boolean;
}) {
  const createPolicy = useCreateAclPolicy();
  const [ptype, setPtype] = useState("p");
  const [ruleCsv, setRuleCsv] = useState("");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Casbin policies</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : policies.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No Casbin policies for this tenant yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-3 py-2 text-left">ptype</th>
                  <th className="px-3 py-2 text-left">v0..v5</th>
                </tr>
              </thead>
              <tbody>
                {policies.map((p) => (
                  <tr key={p.id} className="border-t">
                    <td className="px-3 py-2 font-mono">{p.ptype}</td>
                    <td className="px-3 py-2 font-mono text-xs">
                      {[p.v0, p.v1, p.v2, p.v3, p.v4, p.v5]
                        .filter(Boolean)
                        .join(", ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="ptype">ptype</Label>
            <Input
              id="ptype"
              value={ptype}
              onChange={(e) => setPtype(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="rule">Rule (comma-separated values)</Label>
            <Input
              id="rule"
              value={ruleCsv}
              onChange={(e) => setRuleCsv(e.target.value)}
              placeholder="sub, obj, act, ..."
            />
          </div>
        </div>
        <Button
          type="button"
          disabled={createPolicy.isPending}
          onClick={() =>
            createPolicy.mutate({
              ptype,
              rule: ruleCsv
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            })
          }
        >
          Save policy
        </Button>
      </CardContent>
    </Card>
  );
}
