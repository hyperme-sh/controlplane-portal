"use client";

import { useMemo, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useCreateSociaclShare,
  useSociaclEvaluate,
} from "@/hooks/use-acl";
import {
  buildPredicate,
  buildShareCreateBody,
  buildViewerContext,
  decisionLabel,
  reasonLabel,
  safeErrorMessage,
  summarizePolicy,
  type SociACLDecision,
  type SociACLResourceKind,
  type SociACLShareMode,
} from "@/lib/sociacl-helpers";

const STEPS = ["Who", "What", "Constraints", "Preview"] as const;

type UserOption = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
};

type GroupOption = { id: string; name: string };

export function SociaclBuilder({
  users,
  groups,
}: {
  users: UserOption[];
  groups: GroupOption[];
}) {
  const createShare = useCreateSociaclShare();
  const evaluate = useSociaclEvaluate();

  const [step, setStep] = useState(0);
  const [ownerUserId, setOwnerUserId] = useState("");
  const [memberOfGroupId, setMemberOfGroupId] = useState("");
  const [minVerificationLevel, setMinVerificationLevel] = useState("2");

  const [resourceKind, setResourceKind] =
    useState<SociACLResourceKind>("attribute_bundle");
  const [resourceUserId, setResourceUserId] = useState("");
  const [resourceGroupId, setResourceGroupId] = useState("");
  const [bundleLabel, setBundleLabel] = useState("orientation");
  const [mode, setMode] = useState<SociACLShareMode>("release_if_match");
  const [maxUses, setMaxUses] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  const [maxDistance, setMaxDistance] = useState("10");
  const [distanceUnit, setDistanceUnit] = useState<"km" | "mi">("mi");
  const [minVouchCount, setMinVouchCount] = useState("");
  const [politicalTolerance, setPoliticalTolerance] = useState("unspecified");
  const [handleAllowlist, setHandleAllowlist] = useState("");
  const [handleBlocklist, setHandleBlocklist] = useState("");

  const [viewerVerification, setViewerVerification] = useState("1");
  const [viewerVouch, setViewerVouch] = useState("");
  const [viewerDistanceKm, setViewerDistanceKm] = useState("8");
  const [viewerPolitical, setViewerPolitical] = useState("unspecified");
  const [viewerHandle, setViewerHandle] = useState("");
  const [viewerSub, setViewerSub] = useState("");

  const [createdShareId, setCreatedShareId] = useState<string | null>(null);
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [decision, setDecision] = useState<SociACLDecision | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const predicate = useMemo(
    () =>
      buildPredicate({
        minVerificationLevel,
        minVouchCount,
        maxDistance,
        distanceUnit,
        politicalTolerance,
        memberOfGroupId,
        handleAllowlist,
        handleBlocklist,
      }),
    [
      minVerificationLevel,
      minVouchCount,
      maxDistance,
      distanceUnit,
      politicalTolerance,
      memberOfGroupId,
      handleAllowlist,
      handleBlocklist,
    ]
  );

  const owner = users.find((u) => u.id === ownerUserId);
  const requiredGroup = groups.find((g) => g.id === memberOfGroupId);
  const summary = summarizePolicy({
    predicate,
    resourceKind,
    mode,
    bundleLabel,
    ownerLabel: owner?.email,
    groupLabel: requiredGroup?.name,
  });

  async function persistShare() {
    const created = await createShare.mutateAsync(
      buildShareCreateBody({
        resourceKind,
        ownerUserId,
        resourceUserId,
        resourceGroupId,
        bundleLabel,
        mode,
        maxUses,
        expiresAt,
        predicate,
      })
    );
    setCreatedShareId(created.share_id);
    setCreatedToken(created.token);
    return created.token;
  }

  async function onCreateShare() {
    setFormError(null);
    setDecision(null);
    try {
      await persistShare();
    } catch (e) {
      setFormError(safeErrorMessage(e, "Share create failed"));
    }
  }

  async function onEvaluate() {
    setFormError(null);
    try {
      const token = createdToken ?? (await persistShare());
      const result = await evaluate.mutateAsync({
        token,
        context: buildViewerContext({
          sub: viewerSub,
          verificationLevel: viewerVerification,
          vouchCount: viewerVouch,
          distanceKm: viewerDistanceKm,
          politicalView: viewerPolitical,
          crossNetworkHandle: viewerHandle,
        }),
      });
      setDecision(result);
    } catch (e) {
      setFormError(safeErrorMessage(e, "Evaluate failed"));
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">SociACL policy builder</CardTitle>
        <p className="text-sm text-muted-foreground">
          Compose who may see what, under which predicates, then create a share
          and live-evaluate it. Uses existing acl-service share and evaluate
          APIs — distance and vouch stay advisory.
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        <nav
          aria-label="SociACL builder steps"
          className="flex flex-wrap gap-2"
        >
          {STEPS.map((label, i) => (
            <Button
              key={label}
              type="button"
              size="sm"
              variant={step === i ? "default" : "outline"}
              aria-current={step === i ? "step" : undefined}
              onClick={() => setStep(i)}
            >
              {i + 1}. {label}
            </Button>
          ))}
        </nav>

        {step === 0 && (
          <section className="grid gap-4 sm:grid-cols-2" aria-label="Who">
            <Field label="Owner" htmlFor="sociacl-owner">
              <NativeSelect
                id="sociacl-owner"
                value={ownerUserId}
                onChange={setOwnerUserId}
                emptyLabel="No owner (optional)"
                options={users.map((u) => ({
                  value: u.id,
                  label: u.email,
                }))}
              />
            </Field>
            <Field
              label="Requester must be in group"
              htmlFor="sociacl-member-group"
            >
              <NativeSelect
                id="sociacl-member-group"
                value={memberOfGroupId}
                onChange={setMemberOfGroupId}
                emptyLabel="Any group (optional)"
                options={groups.map((g) => ({
                  value: g.id,
                  label: g.name,
                }))}
              />
            </Field>
            <Field
              label="Minimum verification level (0–4)"
              htmlFor="sociacl-min-verification"
            >
              <Input
                id="sociacl-min-verification"
                type="number"
                min={0}
                max={4}
                value={minVerificationLevel}
                onChange={(e) => setMinVerificationLevel(e.target.value)}
              />
            </Field>
          </section>
        )}

        {step === 1 && (
          <section className="grid gap-4 sm:grid-cols-2" aria-label="What">
            <Field label="Resource" htmlFor="sociacl-resource-kind">
              <NativeSelect
                id="sociacl-resource-kind"
                value={resourceKind}
                onChange={(v) => setResourceKind(v as SociACLResourceKind)}
                options={[
                  { value: "attribute_bundle", label: "Attribute bundle" },
                  { value: "user", label: "User" },
                  { value: "group", label: "Group" },
                ]}
              />
            </Field>
            {resourceKind === "user" && (
              <Field label="Shared user" htmlFor="sociacl-resource-user">
                <NativeSelect
                  id="sociacl-resource-user"
                  value={resourceUserId}
                  onChange={setResourceUserId}
                  emptyLabel="Same as owner (optional)"
                  options={users.map((u) => ({
                    value: u.id,
                    label: u.email,
                  }))}
                />
              </Field>
            )}
            {resourceKind === "group" && (
              <Field label="Shared group" htmlFor="sociacl-resource-group">
                <NativeSelect
                  id="sociacl-resource-group"
                  value={resourceGroupId}
                  onChange={setResourceGroupId}
                  emptyLabel="Pick a group"
                  options={groups.map((g) => ({
                    value: g.id,
                    label: g.name,
                  }))}
                />
              </Field>
            )}
            {resourceKind === "attribute_bundle" && (
              <Field label="Bundle label" htmlFor="sociacl-bundle-label">
                <Input
                  id="sociacl-bundle-label"
                  value={bundleLabel}
                  onChange={(e) => setBundleLabel(e.target.value)}
                />
              </Field>
            )}
            <Field label="Share mode" htmlFor="sociacl-mode">
              <NativeSelect
                id="sociacl-mode"
                value={mode}
                onChange={(v) => setMode(v as SociACLShareMode)}
                options={[
                  { value: "release_if_match", label: "Release if match" },
                  { value: "notify_only", label: "Notify owner only" },
                  { value: "negotiate", label: "Negotiate" },
                ]}
              />
            </Field>
            <Field label="Max uses (optional)" htmlFor="sociacl-max-uses">
              <Input
                id="sociacl-max-uses"
                type="number"
                min={1}
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                placeholder="Unlimited while previewing"
              />
            </Field>
            <Field label="Expires at (optional)" htmlFor="sociacl-expires">
              <Input
                id="sociacl-expires"
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
              />
            </Field>
          </section>
        )}

        {step === 2 && (
          <section className="grid gap-4 sm:grid-cols-2" aria-label="Constraints">
            <Field label="Max distance" htmlFor="sociacl-distance">
              <Input
                id="sociacl-distance"
                type="number"
                min={0}
                step="0.1"
                value={maxDistance}
                onChange={(e) => setMaxDistance(e.target.value)}
              />
            </Field>
            <Field label="Distance unit" htmlFor="sociacl-distance-unit">
              <NativeSelect
                id="sociacl-distance-unit"
                value={distanceUnit}
                onChange={(v) => setDistanceUnit(v as "km" | "mi")}
                options={[
                  { value: "mi", label: "Miles" },
                  { value: "km", label: "Kilometers" },
                ]}
              />
            </Field>
            <Field label="Minimum vouch count" htmlFor="sociacl-vouch">
              <Input
                id="sociacl-vouch"
                type="number"
                min={0}
                value={minVouchCount}
                onChange={(e) => setMinVouchCount(e.target.value)}
              />
            </Field>
            <Field
              label="Political filter"
              htmlFor="sociacl-political"
            >
              <NativeSelect
                id="sociacl-political"
                value={politicalTolerance}
                onChange={setPoliticalTolerance}
                emptyLabel="No political filter"
                options={[
                  { value: "unspecified", label: "unspecified" },
                  { value: "prefer_not_to_say", label: "prefer_not_to_say" },
                  { value: "other", label: "other" },
                ]}
              />
            </Field>
            <Field
              label="Handle allowlist (comma-separated)"
              htmlFor="sociacl-allowlist"
            >
              <Input
                id="sociacl-allowlist"
                value={handleAllowlist}
                onChange={(e) => setHandleAllowlist(e.target.value)}
              />
            </Field>
            <Field
              label="Handle blocklist (comma-separated)"
              htmlFor="sociacl-blocklist"
            >
              <Input
                id="sociacl-blocklist"
                value={handleBlocklist}
                onChange={(e) => setHandleBlocklist(e.target.value)}
              />
            </Field>
          </section>
        )}

        {step === 3 && (
          <section className="space-y-4" aria-label="Preview">
            <p className="text-sm">{summary}</p>
            <p className="text-xs text-muted-foreground">
              Evaluate calls POST /acl/sociacl/evaluate. Allow and notify_owner
              decrement remaining uses — leave max uses empty while previewing.
              Raw share tokens stay in memory and are never written to the
              share list.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Simulated viewer verification"
                htmlFor="sociacl-viewer-verification"
              >
                <Input
                  id="sociacl-viewer-verification"
                  type="number"
                  min={0}
                  max={4}
                  value={viewerVerification}
                  onChange={(e) => setViewerVerification(e.target.value)}
                />
              </Field>
              <Field
                label="Simulated viewer distance (km)"
                htmlFor="sociacl-viewer-distance"
              >
                <Input
                  id="sociacl-viewer-distance"
                  type="number"
                  min={0}
                  step="0.1"
                  value={viewerDistanceKm}
                  onChange={(e) => setViewerDistanceKm(e.target.value)}
                />
              </Field>
              <Field
                label="Simulated viewer vouch count"
                htmlFor="sociacl-viewer-vouch"
              >
                <Input
                  id="sociacl-viewer-vouch"
                  type="number"
                  min={0}
                  value={viewerVouch}
                  onChange={(e) => setViewerVouch(e.target.value)}
                />
              </Field>
              <Field
                label="Simulated viewer political view"
                htmlFor="sociacl-viewer-political"
              >
                <NativeSelect
                  id="sociacl-viewer-political"
                  value={viewerPolitical}
                  onChange={setViewerPolitical}
                  emptyLabel="None"
                  options={[
                    { value: "unspecified", label: "unspecified" },
                    { value: "prefer_not_to_say", label: "prefer_not_to_say" },
                    { value: "other", label: "other" },
                  ]}
                />
              </Field>
              <Field
                label="Simulated viewer handle"
                htmlFor="sociacl-viewer-handle"
              >
                <Input
                  id="sociacl-viewer-handle"
                  value={viewerHandle}
                  onChange={(e) => setViewerHandle(e.target.value)}
                />
              </Field>
              <Field
                label="Simulated viewer user id"
                htmlFor="sociacl-viewer-sub"
              >
                <Input
                  id="sociacl-viewer-sub"
                  value={viewerSub}
                  onChange={(e) => setViewerSub(e.target.value)}
                  placeholder="Required only for group membership"
                />
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={createShare.isPending}
                onClick={() => void onCreateShare()}
              >
                Create share
              </Button>
              <Button
                type="button"
                disabled={createShare.isPending || evaluate.isPending}
                onClick={() => void onEvaluate()}
              >
                Evaluate preview
              </Button>
            </div>
            {createdShareId && (
              <p className="text-sm text-muted-foreground">
                Share <span className="font-mono">{createdShareId}</span>{" "}
                created. The raw token is held only for this preview and is
                not written to the share list or logs.
              </p>
            )}
            {decision && (
              <div
                role="status"
                className="rounded-md border bg-muted/40 p-3 text-sm"
              >
                <p className="font-medium">
                  {decisionLabel(decision.decision)}
                </p>
                <p>
                  Reason: {decision.reason_code} —{" "}
                  {reasonLabel(decision.reason_code)}
                </p>
                {decision.matched_predicates.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Matched: {decision.matched_predicates.join(", ")}
                  </p>
                )}
              </div>
            )}
          </section>
        )}

        {formError && (
          <p className="text-sm text-destructive">{formError}</p>
        )}

        <div className="flex justify-between">
          <Button
            type="button"
            variant="outline"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            Back
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={step === STEPS.length - 1}
            onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
          >
            Next
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

function NativeSelect({
  id,
  value,
  onChange,
  options,
  emptyLabel,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  emptyLabel?: string;
}) {
  return (
    <select
      id={id}
      className="flex h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {emptyLabel !== undefined && <option value="">{emptyLabel}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
