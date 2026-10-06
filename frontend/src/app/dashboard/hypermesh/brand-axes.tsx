"use client";

import { useBrand } from "@/components/brand-axes";

export {
  BrandControls,
  BrandProvider,
  DEFAULT_GROUND,
  DEFAULT_READER,
  useBrand,
  useOptionalBrand,
  type BrandValue,
  type Ground,
  type Reader,
} from "@/components/brand-axes";

export async function copyText(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
  }
}

export function CopyId({ value, label }: { value: string; label: string }) {
  const { reader } = useBrand();
  if (reader === "ai") {
    return <span className="hm-mono text-xs">{value}</span>;
  }
  return (
    <button
      type="button"
      className="hm-btn"
      onClick={() => void copyText(value)}
    >
      Copy {label}
    </button>
  );
}

export function certifiedLabel(state: string): "certified" | "not" {
  return state === "green" ? "certified" : "not";
}

export type SellLabel = "sell_pause" | "selling" | "paused";

/** Map Host-reported sell_state to product chips. Never leak n/a, draining, or off. */
export function sellLabel(state: string): SellLabel {
  if (state === "selling") return "selling";
  if (state === "paused") return "paused";
  return "sell_pause";
}

export type TunnelLabel =
  | "not allocated"
  | "revoked"
  | "peer missing"
  | "waiting on the box"
  | "applied";

/** Host desk posture. Never the peer key, endpoint, or client address. */
export function tunnelLabel(host: {
  tunnel_status?: string;
  tunnel_peer_set?: boolean;
  tunnel_ack_applied?: boolean;
}): TunnelLabel {
  if (host.tunnel_status === "revoked") return "revoked";
  if (host.tunnel_status !== "allocated") return "not allocated";
  if (!host.tunnel_peer_set) return "peer missing";
  if (!host.tunnel_ack_applied) return "waiting on the box";
  return "applied";
}
