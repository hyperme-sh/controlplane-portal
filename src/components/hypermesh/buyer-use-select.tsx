import { useId } from "react";

export type BuyerUse = "business" | "personal";

export function BuyerUseSelect({ value, disabled, onChange }: {
  value: BuyerUse | "";
  disabled: boolean;
  onChange: (value: BuyerUse | "") => void;
}) {
  const id = useId();
  return (
    <label htmlFor={id}>
      Intended use
      <select id={id} value={value} disabled={disabled} onChange={(event) => {
        const choice = event.target.value;
        onChange(choice === "business" || choice === "personal" ? choice : "");
      }}>
        <option value="">Select intended use</option>
        <option value="business">Business use</option>
        <option value="personal">Personal use</option>
      </select>
    </label>
  );
}
