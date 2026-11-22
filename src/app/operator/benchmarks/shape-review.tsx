"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useEdgeQueryEnabled } from "@/hooks/use-query-enabled";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import { hypermeshFetch, portalFetchStatus } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";

type Shape = {
  signature: string;
  name: string;
  hardware: { cpu: string; gpus: string[]; memory_bytes: number };
  approved_at: string | null;
};

const endpoint = "/api/v1/hypermesh/host-qualification/shapes";
const gibibytes = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const bytes = new Intl.NumberFormat();

function shapeApprovalError(error: unknown) {
  switch (portalFetchStatus(error)) {
    case 401: return "Your session expired. Sign in again, then refresh the shape list.";
    case 403: return "The selected network requires network administration access to approve a shape.";
    case 404: return "This shape was not found in the selected network. Refresh the shape list.";
    default: return "Could not confirm the approval. Refresh the shape list and try again.";
  }
}

export function ShapeReview() {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shapes = useQuery({
    queryKey: ["certification-shapes", tenantId],
    queryFn: ({ signal }) => {
      if (!tenantId || getEdgeAuthSnapshot().tenantId !== tenantId) {
        throw new Error("Shape read requested after the network changed");
      }
      return hypermeshFetch<{ shapes: Shape[] }>(endpoint, { cache: "no-store", signal });
    },
    enabled: enabled && Boolean(tenantId),
    refetchInterval: 30_000,
  });

  async function approve(signature: string) {
    if (pending) return;
    if (!tenantId || getEdgeAuthSnapshot().tenantId !== tenantId) {
      setError("Reconnect to the selected network before approving a shape.");
      return;
    }
    setPending(signature);
    setError(null);
    try {
      const approved = await hypermeshFetch<Pick<Shape, "signature" | "approved_at">>(
        `${endpoint}/${encodeURIComponent(signature)}/approval`,
        { method: "PUT" },
      );
      if (approved?.signature !== signature || !approved.approved_at) {
        setError("The approval could not be confirmed. Refresh the shape list.");
        return;
      }
      if (getEdgeAuthSnapshot().tenantId !== tenantId) {
        setError("Network changed before approval could be confirmed. Reopen the original network to check the shape.");
        return;
      }
      const refreshed = await shapes.refetch({ throwOnError: true });
      const persisted = refreshed.data?.shapes.find(shape => shape.signature === signature);
      if (persisted?.approved_at !== approved.approved_at) {
        setError("The selected network did not report the approval on refresh. Check this exact shape before retrying.");
      }
    } catch (error) {
      setError(shapeApprovalError(error));
    } finally {
      setPending(null);
    }
  }

  return <section className="space-y-3" aria-labelledby="certification-shapes">
    <h2 id="certification-shapes" className="text-xl font-semibold">Certification shapes</h2>
    <p>Approve a CPU, GPU and memory combination once. Matching hosts can then certify automatically.</p>
    <Button type="button" onClick={() => void shapes.refetch()} disabled={!enabled || !tenantId || shapes.isFetching || Boolean(pending)}>
      Refresh shapes
    </Button>
    {shapes.isLoading && <p role="status">Loading certification shapes…</p>}
    {shapes.isError && <p role="alert">Could not load certification shapes.</p>}
    {error && <p role="alert">{error}</p>}
    {shapes.data?.shapes.length === 0 && <p>No hardware shapes have been reported on this network.</p>}
    {shapes.data?.shapes.length ? <ul className="space-y-2">
      {shapes.data.shapes.map(shape => <li key={shape.signature} className="space-y-2 rounded border p-3">
        <h3 className="font-semibold">{shape.name}</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4">
          <dt>CPU</dt><dd>{shape.hardware.cpu}</dd>
          <dt>GPU</dt><dd>{shape.hardware.gpus.join(", ") || "None reported"}</dd>
          <dt>Memory</dt><dd>{gibibytes.format(shape.hardware.memory_bytes / 2 ** 30)} GiB ({bytes.format(shape.hardware.memory_bytes)} bytes)</dd>
        </dl>
        {shape.approved_at ? <p>Approved</p> :
          <Button type="button" aria-label={`Approve shape ${shape.name}`} disabled={Boolean(pending)}
            onClick={() => void approve(shape.signature)}>
            {pending === shape.signature ? "Approving…" : "Approve shape"}
          </Button>}
      </li>)}
    </ul> : null}
  </section>;
}
