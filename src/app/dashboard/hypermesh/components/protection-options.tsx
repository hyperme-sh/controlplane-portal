"use client";

import type { ProtectionMode } from "@/hooks/use-hypermesh";

export function ProtectionOptions({ value, onChange, disabled = false }: {
  value: ProtectionMode[];
  onChange: (value: ProtectionMode[]) => void;
  disabled?: boolean;
}) {
  const options: { mode: ProtectionMode; label: string }[] = [
    { mode: "physical_memory", label: "Physical RAM protection" },
    { mode: "confidential_execution", label: "Confidential execution" },
  ];
  return (
    <fieldset className="hm-panel space-y-2" disabled={disabled}>
      <legend>Optional protection requirements</legend>
      {options.map(({ mode, label }) => (
        <label key={mode} className="block text-sm">
          <input type="checkbox" checked={value.includes(mode)}
            onChange={(event) => onChange(event.target.checked
              ? [...value, mode] : value.filter((item) => item !== mode))} />{" "}
          {label}
        </label>
      ))}
      <p className="hm-muted text-sm">
        RAM protection covers physical memory access. Confidential execution
        also requires isolation from host administrators. Only qualified hosts
        match your requirements.
      </p>
      {value.length > 0 && <p className="hm-muted text-sm">
        Protected modes are awaiting qualification. No qualified hosts are available yet.
      </p>}
    </fieldset>
  );
}
