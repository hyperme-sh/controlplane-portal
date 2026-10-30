"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useBrand } from "@/app/dashboard/hypermesh/brand-axes";
import {
  EMPTY_PATH_B_RUNS_COPY,
  measuredFieldLabel,
  optionalStamp,
  PATH_B_HOST_HOLD_COPY,
} from "@/app/dashboard/hypermesh/path-b";
import type {
  HardwareClass,
  HostStatus,
  PathBDeviceRuns,
  PathBRun,
} from "@/hooks/use-hypermesh";

export const PATH_B_RUN_DETAIL_HREF = (runId: string) =>
  `/dashboard/hypermesh/performance/runs/${encodeURIComponent(runId)}`;

const RUN_TABLE_COLUMNS = [
  { key: "run_id", human: "Run" },
  { key: "device_id", human: "Device" },
  { key: "class_id", human: "Class" },
  { key: "suite_id", human: "Suite" },
  { key: "status", human: "Status" },
  { key: "path_b_state", human: "Certification" },
  { key: "created_at", human: "Created" },
  { key: "completed_at", human: "Completed" },
  { key: "tokens_per_sec", human: "Tokens / sec" },
  { key: "power_w", human: "Power W" },
  { key: "thermal_c", human: "Thermal C" },
] as const;

function columnLabel(
  reader: "human" | "ai",
  column: (typeof RUN_TABLE_COLUMNS)[number]
): string {
  return reader === "ai" ? column.key : column.human;
}

function runCell(run: PathBRun, key: (typeof RUN_TABLE_COLUMNS)[number]["key"]): string {
  if (key === "tokens_per_sec") return measuredFieldLabel(run.tokens_per_sec);
  if (key === "power_w") return measuredFieldLabel(run.power_w);
  if (key === "thermal_c") return measuredFieldLabel(run.thermal_c);
  if (key === "suite_id") return optionalStamp(run.suite_id);
  if (key === "completed_at") return optionalStamp(run.completed_at);
  return String(run[key]);
}

export function HostDevicePicker({
  hosts,
  selectedId,
  onSelect,
}: {
  hosts: HostStatus[];
  selectedId: string | null;
  onSelect: (deviceId: string) => void;
}) {
  if (hosts.length === 0) {
    return <p className="hm-muted text-sm">No hosts enrolled.</p>;
  }
  return (
    <label>
      Host
      <select
        aria-label="Host device"
        value={selectedId ?? ""}
        onChange={(event) => onSelect(event.target.value)}
      >
        {hosts.map((host) => (
          <option key={host.id} value={host.id}>
            {host.serial} · {host.class_id}
          </option>
        ))}
      </select>
    </label>
  );
}

export function PathBDeviceContext({
  envelope,
  host,
  hardwareClass,
}: {
  envelope: PathBDeviceRuns | undefined;
  host: HostStatus | undefined;
  hardwareClass: HardwareClass | undefined;
}) {
  const { reader } = useBrand();
  const classId = envelope?.class_id ?? host?.class_id;
  if (!envelope && !host) {
    return <p className="hm-muted text-sm">Select a host to load AGX bench runs.</p>;
  }
  return (
    <div className="space-y-1">
      <p>
        {reader === "ai" ? "class_id" : "Class"}:{" "}
        <span className="hm-mono">{classId ?? "—"}</span>
        {hardwareClass ? (
          <span className="hm-muted">
            {" "}
            · {hardwareClass.vendor} {hardwareClass.sku}
          </span>
        ) : null}
      </p>
      <p>
        {reader === "ai" ? "serial" : "Host"}:{" "}
        <span className="hm-mono">{host?.serial ?? "—"}</span>
      </p>
      <p>
        {reader === "ai" ? "device_id" : "Device"}:{" "}
        <span className="hm-mono">{envelope?.device_id ?? host?.id ?? "—"}</span>
      </p>
      <p>
        {reader === "ai" ? "path_b_state" : "Certification"}:{" "}
        <span className="hm-mono">
          {envelope?.path_b_state ?? host?.path_b_state ?? "—"}
        </span>
      </p>
      <p>
        {reader === "ai" ? "last_path_b_at" : "Last certified"}:{" "}
        <span className="hm-mono">
          {optionalStamp(envelope?.last_path_b_at ?? host?.last_path_b_at)}
        </span>
      </p>
    </div>
  );
}

export function PathBRunsTable({ runs }: { runs: PathBRun[] }) {
  const { reader } = useBrand();
  return (
    <table aria-label="AGX bench runs">
      <thead>
        <tr>
          {RUN_TABLE_COLUMNS.map((column) => (
            <th key={column.key}>{columnLabel(reader, column)}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {runs.length === 0 ? (
          <tr>
            <td colSpan={RUN_TABLE_COLUMNS.length}>{EMPTY_PATH_B_RUNS_COPY}</td>
          </tr>
        ) : (
          runs.map((run) => (
            <tr key={run.run_id}>
              {RUN_TABLE_COLUMNS.map((column) => (
                <td key={column.key} className="hm-mono">
                  {column.key === "run_id" ? (
                    <Link href={PATH_B_RUN_DETAIL_HREF(run.run_id)}>{run.run_id}</Link>
                  ) : (
                    runCell(run, column.key)
                  )}
                </td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}

export function PathBRunDetail({ run }: { run: PathBRun }) {
  const { reader } = useBrand();
  const rows: { key: keyof PathBRun; human: string; value: string }[] = [
    { key: "run_id", human: "Run", value: run.run_id },
    { key: "device_id", human: "Device", value: run.device_id },
    { key: "class_id", human: "Class", value: run.class_id },
    { key: "suite_id", human: "Suite", value: optionalStamp(run.suite_id) },
    { key: "status", human: "Status", value: run.status },
    { key: "path_b_state", human: "Certification", value: run.path_b_state },
    { key: "created_at", human: "Created", value: run.created_at },
    { key: "completed_at", human: "Completed", value: optionalStamp(run.completed_at) },
    {
      key: "tokens_per_sec",
      human: "Tokens / sec",
      value: measuredFieldLabel(run.tokens_per_sec),
    },
    { key: "power_w", human: "Power W", value: measuredFieldLabel(run.power_w) },
    { key: "thermal_c", human: "Thermal C", value: measuredFieldLabel(run.thermal_c) },
  ];
  return (
    <dl>
      {rows.map((row) => (
        <div key={row.key}>
          <dt className="hm-muted text-sm">
            {reader === "ai" ? row.key : row.human}
          </dt>
          <dd className="hm-mono">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PathBHostHold() {
  return <p className="hm-muted text-sm">{PATH_B_HOST_HOLD_COPY}</p>;
}

export function useSelectedHostId(hosts: HostStatus[]): {
  selectedId: string | null;
  setSelectedId: (id: string) => void;
  selected: HostStatus | undefined;
} {
  const [pickedId, setPickedId] = useState<string | null>(null);
  const selectedId =
    pickedId && hosts.some((host) => host.id === pickedId)
      ? pickedId
      : (hosts[0]?.id ?? null);

  useEffect(() => {
    if (pickedId && !hosts.some((host) => host.id === pickedId)) {
      setPickedId(null);
    }
  }, [hosts, pickedId]);

  const selected = hosts.find((host) => host.id === selectedId);
  return { selectedId, setSelectedId: setPickedId, selected };
}
