import type { CatalogEntry, HostStatus, RenterHost } from "@/hooks/use-hypermesh";

type State = "certified" | "soak_pending" | "candidate" | "green" | "red" | "under_override" | "never_run" | "not_certified";
const labels: Record<State, string> = {
  certified: "Certified",
  soak_pending: "Soak pending",
  candidate: "Candidate",
  green: "Green",
  red: "Red",
  under_override: "Under override",
  never_run: "Never run",
  not_certified: "Not certified",
};

function Badge({ state }: { state: State }) {
  return (
    <span
      className={`hm-chip ${state === "certified" || state === "green" ? "hm-pass" : state === "red" ? "hm-fail" : "hm-hold"}`}
      data-certification-state={state}
    >
      {labels[state]}
    </span>
  );
}

export function CatalogCertificationBadge({ entry }: { entry: Pick<CatalogEntry, "certified" | "certification_state"> }) {
  // Older planes only provide the boolean. Never infer a pending soak from origin.
  const state = entry.certified
    ? "certified"
    : entry.certification_state === "soak_pending" ? "soak_pending" : "candidate";
  return <Badge state={state} />;
}

export function HostCertificationBadge({ host }: { host: Pick<HostStatus, "path_b_state" | "schedule_hold"> | Pick<RenterHost, "path_b_state" | "schedule_hold" | "certified"> }) {
  const state = host.schedule_hold
    ? "under_override"
    : host.path_b_state === "green" ? "green"
    : host.path_b_state === "suspended" ? "red"
    : host.path_b_state === undefined && "certified" in host && host.certified ? "green"
    : host.path_b_state === "never-run" ? "never_run" : "not_certified";
  return <Badge state={state} />;
}
