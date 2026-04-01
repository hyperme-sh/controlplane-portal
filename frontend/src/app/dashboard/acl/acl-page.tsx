"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAclPolicies, useCreateAclPolicy } from "@/hooks/use-acl";
import type { components } from "@/lib/schema/panopticon-api";

type PolicyRow = components["schemas"]["PolicyRowResponse"];
type SociACLPredicate = components["schemas"]["SociACLPredicate"];
type PoliticalViewCategory =
  components["schemas"]["PoliticalViewCategory"];

export function AclPage() {
  const { data: policies, isLoading } = useAclPolicies();
  const createPolicy = useCreateAclPolicy();

  const [ptype, setPtype] = useState("p");
  const [ruleCsv, setRuleCsv] = useState("");

  const [pred, setPred] = useState<SociACLPredicate>({
    min_verification_level: 2,
    min_vouch_count: null,
    max_distance_km: null,
    required_political_tolerance: null,
    member_of_group_id: null,
    cross_network_handle_allowlist: null,
    cross_network_handle_blocklist: null,
  });

  const [previewCtx, setPreviewCtx] = useState({
    verification_level: 1,
    political_view: "unspecified" as PoliticalViewCategory,
  });

  const previewText = useMemo(() => {
    const minV = pred.min_verification_level ?? 0;
    const canSeeSensitive =
      previewCtx.verification_level >= minV && minV > 0;
    const ownerPreview = canSeeSensitive
      ? { political: previewCtx.political_view, sexual_orientation: "—" }
      : { political: "[redacted]", sexual_orientation: "[redacted]" };
    return JSON.stringify(
      {
        predicate: pred,
        simulatedViewer: previewCtx,
        dataPreviewRespectingSociACL: ownerPreview,
      },
      null,
      2
    );
  }, [pred, previewCtx]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-semibold">ACL &amp; SociACL</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Casbin policies on acl-service; SociACL builder with client-side preview
          (sensitive fields redacted when simulated verification is below minimum).
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Casbin policies</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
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
                  {(policies as PolicyRow[] | undefined)?.map((p) => (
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

      <Card>
        <CardHeader>
          <CardTitle className="text-base">SociACL predicate (visual)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Min verification level (0–4)</Label>
              <Input
                type="number"
                min={0}
                max={4}
                value={pred.min_verification_level ?? ""}
                onChange={(e) =>
                  setPred((p) => ({
                    ...p,
                    min_verification_level: e.target.value
                      ? Number(e.target.value)
                      : null,
                  }))
                }
              />
            </div>
            <div>
              <Label>Max distance km</Label>
              <Input
                type="number"
                value={pred.max_distance_km ?? ""}
                onChange={(e) =>
                  setPred((p) => ({
                    ...p,
                    max_distance_km: e.target.value
                      ? Number(e.target.value)
                      : null,
                  }))
                }
              />
            </div>
          </div>
          <div>
            <Label>Preview — simulated viewer verification</Label>
            <Input
              type="number"
              min={0}
              max={4}
              value={previewCtx.verification_level}
              onChange={(e) =>
                setPreviewCtx((c) => ({
                  ...c,
                  verification_level: Number(e.target.value),
                }))
              }
            />
          </div>
          <pre className="max-h-64 overflow-auto rounded-md border bg-muted/40 p-3 text-xs">
            {previewText}
          </pre>
          <p className="text-xs text-muted-foreground">
            Live evaluation uses POST /acl/sociacl/evaluate with a share token after
            creating a share link.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
