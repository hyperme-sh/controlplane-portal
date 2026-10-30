/** Null measured AGX bench fields stay unlabeled until a soak is stored. Never coerce to 0. */
export const NOT_SOAKED_COPY = "not soaked";

export const EMPTY_PATH_B_RUNS_COPY =
  "No AGX bench runs. Empty is correct when this host is certified and no bench job is stored.";

export const PATH_B_HOST_HOLD_COPY =
  "Host certification tables are on the host desk.";

export function measuredFieldLabel(
  value: number | null | undefined
): string {
  if (value === null || value === undefined) return NOT_SOAKED_COPY;
  return String(value);
}

export function optionalStamp(value: string | null | undefined): string {
  return value ?? "—";
}
