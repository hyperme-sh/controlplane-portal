"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type Ground = "dark" | "light";
export type Reader = "human" | "ai";

export const DEFAULT_GROUND: Ground = "dark";
export const DEFAULT_READER: Reader = "human";

const GROUND_KEY = "hypermesh-ground";
const READER_KEY = "hypermesh-reader";

type BrandValue = {
  ground: Ground;
  reader: Reader;
  setGround: (ground: Ground) => void;
  setReader: (reader: Reader) => void;
};

const BrandContext = createContext<BrandValue | null>(null);

function isGround(value: string | null): value is Ground {
  return value === "dark" || value === "light";
}

function isReader(value: string | null): value is Reader {
  return value === "human" || value === "ai";
}

export function BrandProvider({ children }: { children: ReactNode }) {
  const [ground, setGroundState] = useState<Ground>(DEFAULT_GROUND);
  const [reader, setReaderState] = useState<Reader>(DEFAULT_READER);
  const groundRef = useRef<Ground>(ground);
  const readerRef = useRef<Reader>(reader);

  useEffect(() => {
    const storedGround = localStorage.getItem(GROUND_KEY);
    const storedReader = localStorage.getItem(READER_KEY);
    const nextGround = isGround(storedGround) ? storedGround : DEFAULT_GROUND;
    const nextReader = isReader(storedReader) ? storedReader : DEFAULT_READER;
    groundRef.current = nextGround;
    readerRef.current = nextReader;
    setGroundState(nextGround);
    setReaderState(nextReader);
  }, []);

  const setGround = useCallback((next: Ground) => {
    groundRef.current = next;
    setGroundState(next);
    localStorage.setItem(GROUND_KEY, next);
  }, []);

  const setReader = useCallback((next: Reader) => {
    readerRef.current = next;
    setReaderState(next);
    localStorage.setItem(READER_KEY, next);
  }, []);

  return (
    <BrandContext.Provider value={{ ground, reader, setGround, setReader }}>
      {children}
    </BrandContext.Provider>
  );
}

export function useOptionalBrand(): BrandValue | null {
  return useContext(BrandContext);
}

export function useBrand(): BrandValue {
  const value = useOptionalBrand();
  if (value === null) {
    throw new Error("useBrand must be used within BrandProvider");
  }
  return value;
}

function AxisToggle<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { id: T; name: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <div className="hm-axis" role="group" aria-label={label}>
      {options.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            className={active ? "hm-axis-on" : undefined}
            onClick={() => onChange(option.id)}
          >
            {option.name}
          </button>
        );
      })}
    </div>
  );
}

export function BrandControls() {
  const { ground, reader, setGround, setReader } = useBrand();

  return (
    <div className="hm-brand-controls">
      <AxisToggle
        label="Ground"
        value={ground}
        onChange={setGround}
        options={[
          { id: "dark", name: "Dark" },
          { id: "light", name: "Paper" },
        ]}
      />
      <AxisToggle
        label="Reader"
        value={reader}
        onChange={setReader}
        options={[
          { id: "human", name: "Human" },
          { id: "ai", name: "AI" },
        ]}
      />
    </div>
  );
}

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
