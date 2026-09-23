/** Static registry. Remote manifests are out of scope. No Payments plugin. */

export type OperatorPlugin = {
  id: string;
  network: string;
  title: string;
  kind: "builtin" | "slot";
  actions: string[];
  permission: string;
  emptyReason?: string;
  programActions?: string[];
  resolveActions?: string[];
};

export const TENNESSEE_EMPTY_REASON =
  "Tennessee Windage missions, devices, and reticle are not an operator dashboard in this cut. The slot stays empty until that module is written in this repo.";

export const OPERATOR_PLUGINS: OperatorPlugin[] = [
  {
    id: "hypermesh.aiuditor",
    network: "hypermesh",
    title: "AIuditor",
    kind: "builtin",
    actions: ["violation_create", "approval_resolve", "suite_edit"],
    permission: "operator:support",
    programActions: ["suite_edit"],
  },
  {
    id: "hypermesh.models",
    network: "hypermesh",
    title: "Models",
    kind: "builtin",
    actions: ["suite_edit"],
    permission: "operator:support",
    programActions: ["suite_edit"],
  },
  {
    id: "hypermesh.hosts",
    network: "hypermesh",
    title: "Hosts",
    kind: "builtin",
    actions: [
      "sell_pause",
      "schedule_hold",
      "schedule_restore",
      "deenroll",
      "enroll_token",
    ],
    permission: "operator:support",
    resolveActions: ["schedule_hold", "schedule_restore"],
  },
  {
    id: "hypermesh.aimmune",
    network: "hypermesh",
    title: "AImmune",
    kind: "builtin",
    actions: ["ticket_resolve", "grant_resolve", "grant_revoke"],
    permission: "operator:resolve",
  },
  {
    id: "tennessee-windage",
    network: "tennessee-windage",
    title: "Tennessee Windage",
    kind: "slot",
    actions: [],
    permission: "operator:console",
    emptyReason: TENNESSEE_EMPTY_REASON,
  },
];

export function pluginsFor(network: string): OperatorPlugin[] {
  return OPERATOR_PLUGINS.filter((plugin) => plugin.network === network);
}

export function pluginById(id: string): OperatorPlugin | undefined {
  return OPERATOR_PLUGINS.find((plugin) => plugin.id === id);
}
