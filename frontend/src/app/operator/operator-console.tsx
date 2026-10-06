"use client";

import Link from "next/link";
import { BenchmarkReview } from "@/app/operator/benchmarks/benchmark-review";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  consoleAllowed,
  programAllowed,
  resolveAllowed,
  supportAllowed,
} from "@/lib/operator/access";
import {
  OPERATOR_PLUGINS,
  pluginById,
  pluginsFor,
  type OperatorPlugin,
} from "@/lib/operator/plugins";
import { cn } from "@/lib/utils";

export type OperatorScreen =
  | "benchmarks"
  | "home"
  | "directory"
  | "networks"
  | "subject"
  | "audit"
  | "features"
  | "plugin";

const NAV: { href: string; screen: OperatorScreen; label: string }[] = [
  { href: "/operator/benchmarks", screen: "benchmarks", label: "Benchmarks" },
  { href: "/operator", screen: "home", label: "Home" },
  { href: "/operator/directory", screen: "directory", label: "Directory" },
  { href: "/operator/networks", screen: "networks", label: "Networks" },
  { href: "/operator/subject", screen: "subject", label: "Subject" },
  { href: "/operator/audit", screen: "audit", label: "Audit" },
  { href: "/operator/features", screen: "features", label: "Features" },
];

export type BanRow = {
  id: string;
  subjectKind: "user" | "group" | "device";
  subjectId: string;
  reason: string;
  createdBy: string;
  active: boolean;
  liftReason?: string;
};

export type HostPosture = {
  serial: string;
  className: string;
  enrolled: boolean;
  certification: "never-run" | "green" | "suspended";
  sell: "selling" | "paused" | "draining" | "off" | "n/a";
  scheduleHold: boolean;
  banned: boolean;
  pauseRequested: boolean;
};

type Props = {
  screen: OperatorScreen;
  pluginId?: string;
  claims: string[];
  roles?: string[];
  groups?: string[];
  tenants?: { id: string; name: string }[];
  initialTenantId?: string | null;
  /** pending: picker only, until the tenant-session JWT is checked. */
  gate?: "open" | "closed" | "pending";
  onPickTenant?: (tenantId: string) => void;
};

export function OperatorConsole({
  screen,
  pluginId,
  claims,
  roles = [],
  groups = [],
  tenants = [
    { id: "tenant-a", name: "Tenant A" },
    { id: "tenant-b", name: "Tenant B" },
  ],
  initialTenantId = null,
  gate,
  onPickTenant,
}: Props) {
  const [tenantId, setTenantId] = useState<string | null>(initialTenantId);
  const [caseId, setCaseId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [reason, setReason] = useState("");
  const [ban, setBan] = useState<BanRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mailNote, setMailNote] = useState<string | null>(null);
  const [host, setHost] = useState<HostPosture>({
    serial: "AGX-1",
    className: "agx-large",
    enrolled: true,
    certification: "green",
    sell: "selling",
    scheduleHold: false,
    banned: false,
    pauseRequested: false,
  });
  const [ticketId, setTicketId] = useState("");
  const [grantId, setGrantId] = useState("");
  const [openedCase, setOpenedCase] = useState<string | null>(null);

  const allowed =
    gate === "pending"
      ? false
      : gate === "open"
        ? true
        : gate === "closed"
          ? false
          : consoleAllowed(claims, roles, groups);
  const pending = gate === "pending";
  const support = supportAllowed(claims);
  const program = programAllowed(claims);
  const resolve = resolveAllowed(claims);

  function pickTenant(id: string) {
    setTenantId(id);
    setCaseId(null);
    setQuery("");
    setBan(null);
    setNotice(null);
    setOpenedCase(null);
    onPickTenant?.(id);
  }

  if (pending) {
    return (
      <main className="p-6">
        <h1 className="text-xl font-semibold">Select a tenant</h1>
        <p>Nothing runs until a tenant is selected. There is no cross-tenant search.</p>
        <Label htmlFor="operator-tenant">Tenant</Label>
        <select
          id="operator-tenant"
          className="mt-1 rounded border border-border bg-background px-2 py-1 text-sm"
          value=""
          onChange={(event) => {
            if (event.target.value) pickTenant(event.target.value);
          }}
        >
          <option value="">Select a tenant</option>
          {tenants.map((tenant) => (
            <option key={tenant.id} value={tenant.id}>
              {tenant.name}
            </option>
          ))}
        </select>
        <Label htmlFor="operator-tenant-id" className="mt-3 block">
          Tenant id
        </Label>
        <Input
          id="operator-tenant-id"
          placeholder="Tenant id"
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            const next = event.currentTarget.value.trim();
            if (next) pickTenant(next);
          }}
        />
      </main>
    );
  }

  if (!allowed) {
    return (
      <main className="p-6">
        <h1 className="text-xl font-semibold">Operator console</h1>
        <p role="alert">operator:console required</p>
        <p className="text-sm text-muted-foreground">
          Org admin, org owner, product groups, and host:manage_tenants do not
          open this console.
        </p>
      </main>
    );
  }

  return (
    <div className="flex min-h-screen">
      <aside className="w-56 border-r border-border p-4">
        <div className="mb-4 font-semibold">Operator</div>
        <Label htmlFor="operator-tenant">Tenant</Label>
        <select
          id="operator-tenant"
          className="mb-4 mt-1 w-full rounded border border-border bg-background px-2 py-1 text-sm"
          value={tenantId ?? ""}
          onChange={(event) => {
            const next = event.target.value;
            if (next) pickTenant(next);
          }}
        >
          <option value="">Select a tenant</option>
          {tenants.map((tenant) => (
            <option key={tenant.id} value={tenant.id}>
              {tenant.name}
            </option>
          ))}
        </select>
        <Label htmlFor="operator-tenant-id" className="mt-2 block">
          Tenant id
        </Label>
        <Input
          id="operator-tenant-id"
          className="mb-4"
          placeholder="Tenant id"
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            const next = event.currentTarget.value.trim();
            if (next) pickTenant(next);
          }}
        />
        {tenantId ? (
          <nav className="flex flex-col gap-1 text-sm">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "rounded px-2 py-1 hover:bg-muted",
                  screen === item.screen && "bg-muted"
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        ) : (
          <p className="text-sm text-muted-foreground">
            Pick a tenant before search or a case.
          </p>
        )}
      </aside>
      <main className="flex-1 p-6">
        {!tenantId ? (
          <section>
            <h1 className="text-xl font-semibold">Select a tenant</h1>
            <p>Nothing runs until a tenant is selected. There is no cross-tenant search.</p>
          </section>
        ) : (
          <TenantScreens
            screen={screen}
            pluginId={pluginId}
            tenantId={tenantId}
            support={support}
            program={program}
            resolve={resolve}
            query={query}
            setQuery={setQuery}
            reason={reason}
            setReason={setReason}
            caseId={caseId}
            setCaseId={setCaseId}
            ban={ban}
            setBan={setBan}
            notice={notice}
            setNotice={setNotice}
            mailNote={mailNote}
            setMailNote={setMailNote}
            host={host}
            setHost={setHost}
            ticketId={ticketId}
            setTicketId={setTicketId}
            grantId={grantId}
            setGrantId={setGrantId}
            openedCase={openedCase}
            setOpenedCase={setOpenedCase}
          />
        )}
      </main>
    </div>
  );
}

function TenantScreens(props: {
  screen: OperatorScreen;
  pluginId?: string;
  tenantId: string;
  support: boolean;
  program: boolean;
  resolve: boolean;
  query: string;
  setQuery: (value: string) => void;
  reason: string;
  setReason: (value: string) => void;
  caseId: string | null;
  setCaseId: (value: string | null) => void;
  ban: BanRow | null;
  setBan: (value: BanRow | null) => void;
  notice: string | null;
  setNotice: (value: string | null) => void;
  mailNote: string | null;
  setMailNote: (value: string | null) => void;
  host: HostPosture;
  setHost: (value: HostPosture) => void;
  ticketId: string;
  setTicketId: (value: string) => void;
  grantId: string;
  setGrantId: (value: string) => void;
  openedCase: string | null;
  setOpenedCase: (value: string | null) => void;
}) {
  if (props.screen === "benchmarks") {
    return props.program ? <BenchmarkReview /> : <p role="alert">Network benchmark review requires operator:program.</p>;
  }
  const plugin = props.pluginId ? pluginById(props.pluginId) : undefined;
  if (!props.support && props.screen !== "features" && props.screen !== "plugin") {
    return (
      <p role="alert">
        operator:support required for directory, subject, and network support.
      </p>
    );
  }
  if (props.screen === "home") {
    return (
      <section>
        <h1 className="text-xl font-semibold">Home</h1>
        <p className="mb-3 text-sm">Search inside {props.tenantId} only.</p>
        <Label htmlFor="home-search">Email, org, serial, or lease</Label>
        <Input
          id="home-search"
          value={props.query}
          onChange={(event) => props.setQuery(event.target.value)}
          placeholder="Search this tenant"
        />
        {props.query ? (
          <p className="mt-3 text-sm">No cross-tenant results. Query stays in this tenant.</p>
        ) : null}
      </section>
    );
  }
  if (props.screen === "directory") {
    return (
      <section>
        <h1 className="text-xl font-semibold">Directory</h1>
        <Label htmlFor="dir-search">Email or legal name</Label>
        <Input
          id="dir-search"
          value={props.query}
          onChange={(event) => props.setQuery(event.target.value)}
        />
        <p className="mt-3 text-sm">
          Active, soft-deleted, and banned are separate. Invite stays on the org portal.
        </p>
        <p className="text-sm">No invite button on this screen.</p>
      </section>
    );
  }
  if (props.screen === "subject") {
    return (
      <SubjectScreen
        reason={props.reason}
        setReason={props.setReason}
        ban={props.ban}
        setBan={props.setBan}
        notice={props.notice}
        setNotice={props.setNotice}
        mailNote={props.mailNote}
        setMailNote={props.setMailNote}
        caseId={props.caseId}
        setCaseId={props.setCaseId}
      />
    );
  }
  if (props.screen === "networks") {
    return (
      <section>
        <h1 className="text-xl font-semibold">Networks</h1>
        <p className="text-sm">One Hypermesh control URL. Peer rows live in this plane&apos;s Postgres.</p>
        <ul className="mt-3 text-sm">
          <li>Hypermesh control: configured URL</li>
          <li>Catalog TURN, oracles, payments-access: health only</li>
          <li>s3r.ch is a catalog card, not a peer to join and not a Stripe case</li>
        </ul>
      </section>
    );
  }
  if (props.screen === "audit") {
    return (
      <section>
        <h1 className="text-xl font-semibold">Audit</h1>
        <p className="text-sm">Operator actions in {props.tenantId}. Mail rows store kind, not the link.</p>
      </section>
    );
  }
  if (props.screen === "features") {
    return <FeatureHost program={props.program} resolve={props.resolve} />;
  }
  if (props.screen === "plugin" && plugin) {
    return (
      <PluginScreen
        plugin={plugin}
        program={props.program}
        resolve={props.resolve}
        support={props.support}
        host={props.host}
        setHost={props.setHost}
        ticketId={props.ticketId}
        setTicketId={props.setTicketId}
        grantId={props.grantId}
        setGrantId={props.setGrantId}
        openedCase={props.openedCase}
        setOpenedCase={props.setOpenedCase}
        reason={props.reason}
        setReason={props.setReason}
      />
    );
  }
  return <p>Unknown screen</p>;
}

function SubjectScreen({
  reason,
  setReason,
  ban,
  setBan,
  notice,
  setNotice,
  mailNote,
  setMailNote,
  setCaseId,
}: {
  reason: string;
  setReason: (value: string) => void;
  ban: BanRow | null;
  setBan: (value: BanRow | null) => void;
  notice: string | null;
  setNotice: (value: string | null) => void;
  mailNote: string | null;
  setMailNote: (value: string | null) => void;
  caseId: string | null;
  setCaseId: (value: string | null) => void;
}) {
  return (
    <section>
      <h1 className="text-xl font-semibold">Subject</h1>
      <p className="mb-3 text-sm">
        Ban is durable. There is no user Suspend button. Soft-delete is not a ban.
      </p>
      <Label htmlFor="subject-reason">Reason</Label>
      <Input
        id="subject-reason"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <div className="mt-3 flex gap-2">
        {!ban?.active ? (
          <Button
            type="button"
            disabled={!reason.trim()}
            onClick={() => {
              setBan({
                id: "ban-1",
                subjectKind: "user",
                subjectId: "user-1",
                reason,
                createdBy: "operator",
                active: true,
              });
              setCaseId("user-1");
              setNotice("Banned");
              setMailNote("message was not sent");
            }}
          >
            Ban
          </Button>
        ) : (
          <Button
            type="button"
            disabled={!reason.trim()}
            onClick={() => {
              setBan({ ...ban, active: false, liftReason: reason });
              setNotice("Ban lifted");
              setMailNote("message was not sent");
            }}
          >
            Lift ban
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={() => setMailNote("message was not sent")}
        >
          Reset password
        </Button>
      </div>
      {notice ? <p className="mt-3">{notice}</p> : null}
      {ban?.active ? (
        <p>
          Banned since this case. Reason: {ban.reason}. By {ban.createdBy}.
        </p>
      ) : null}
      {mailNote ? <p role="status">{mailNote}</p> : null}
      <p className="mt-4 text-sm text-muted-foreground">
        Cert suspended is a displayed result. Sell pause and schedule hold are
        temporary and do not write the ban record.
      </p>
    </section>
  );
}

function FeatureHost({
  program,
  resolve,
}: {
  program: boolean;
  resolve: boolean;
}) {
  const networks = useMemo(
    () => Array.from(new Set(OPERATOR_PLUGINS.map((plugin) => plugin.network))),
    []
  );
  const [network, setNetwork] = useState<string | null>(null);
  return (
    <section>
      <h1 className="text-xl font-semibold">Features</h1>
      <Label htmlFor="network">Network</Label>
      <select
        id="network"
        className="mt-1 rounded border border-border bg-background px-2 py-1 text-sm"
        value={network ?? ""}
        onChange={(event) => setNetwork(event.target.value || null)}
      >
        <option value="">Select a network</option>
        {networks.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
      {network ? (
        <ul className="mt-4 flex flex-col gap-2">
          {pluginsFor(network).map((plugin) => (
            <li key={plugin.id}>
              <Link href={`/operator/features/${plugin.id}`} className="underline">
                {plugin.title}
              </Link>
              <span className="ml-2 text-sm text-muted-foreground">{plugin.kind}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm">Pick one network at a time.</p>
      )}
      <p className="sr-only">
        program {String(program)} resolve {String(resolve)}
      </p>
    </section>
  );
}

function PluginScreen({
  plugin,
  program,
  resolve,
  support,
  host,
  setHost,
  ticketId,
  setTicketId,
  grantId,
  setGrantId,
  openedCase,
  setOpenedCase,
  reason,
  setReason,
}: {
  plugin: OperatorPlugin;
  program: boolean;
  resolve: boolean;
  support: boolean;
  host: HostPosture;
  setHost: (value: HostPosture) => void;
  ticketId: string;
  setTicketId: (value: string) => void;
  grantId: string;
  setGrantId: (value: string) => void;
  openedCase: string | null;
  setOpenedCase: (value: string | null) => void;
  reason: string;
  setReason: (value: string) => void;
}) {
  if (plugin.kind === "slot") {
    return (
      <section>
        <h1 className="text-xl font-semibold">{plugin.title}</h1>
        <p>{plugin.emptyReason}</p>
      </section>
    );
  }
  if (plugin.id === "hypermesh.hosts") {
    return (
      <section>
        <h1 className="text-xl font-semibold">Hosts</h1>
        <p className="text-sm">Posture only. Image and firmware stay on the box.</p>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <dt>Serial</dt>
          <dd>{host.serial}</dd>
          <dt>Class</dt>
          <dd>{host.className}</dd>
          <dt>Enrolled</dt>
          <dd>{host.enrolled ? "enrolled" : "not enrolled"}</dd>
          <dt>Certification</dt>
          <dd>{host.certification}</dd>
          <dt>Sell</dt>
          <dd>{host.pauseRequested ? "pause requested" : host.sell}</dd>
          <dt>Schedule hold</dt>
          <dd>{host.scheduleHold ? "held" : "clear"}</dd>
          <dt>Device ban</dt>
          <dd>{host.banned ? "banned" : "none"}</dd>
        </dl>
        <Label htmlFor="host-reason" className="mt-3 block">
          Reason
        </Label>
        <Input
          id="host-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          {support ? (
            <>
              <Button
                type="button"
                disabled={!reason.trim() || host.pauseRequested}
                onClick={() => setHost({ ...host, pauseRequested: true })}
              >
                Pause selling
              </Button>
              <Button type="button" variant="outline" disabled={!reason.trim()}>
                Deenroll
              </Button>
              <Button type="button" variant="outline" disabled={!reason.trim()}>
                Mint enroll token
              </Button>
            </>
          ) : null}
          {resolve ? (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={!reason.trim()}
                onClick={() => setHost({ ...host, scheduleHold: true })}
              >
                Hold scheduling
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!reason.trim() || !host.scheduleHold}
                onClick={() => setHost({ ...host, scheduleHold: false })}
              >
                Restore scheduling
              </Button>
            </>
          ) : (
            <p className="text-sm">Cert hold and restore require operator:resolve.</p>
          )}
        </div>
      </section>
    );
  }
  if (plugin.id === "hypermesh.aimmune") {
    return (
      <section>
        <h1 className="text-xl font-semibold">AImmune plane case</h1>
        <p className="mb-3 text-sm">
          Open a ticket or a grant by id. This screen does not list plane tickets.
        </p>
        <Label htmlFor="ticket-id">Ticket id</Label>
        <Input
          id="ticket-id"
          value={ticketId}
          onChange={(event) => setTicketId(event.target.value)}
        />
        <Label htmlFor="grant-id" className="mt-2 block">
          Grant id
        </Label>
        <Input
          id="grant-id"
          value={grantId}
          onChange={(event) => setGrantId(event.target.value)}
        />
        <Button
          type="button"
          className="mt-3"
          disabled={!ticketId.trim() && !grantId.trim()}
          onClick={() => setOpenedCase(ticketId.trim() || grantId.trim())}
        >
          Open case
        </Button>
        {openedCase ? <p className="mt-3">Case {openedCase}</p> : null}
        {resolve && openedCase ? (
          <div className="mt-3 flex gap-2">
            <Button type="button">Resolve</Button>
            <Button type="button" variant="outline">
              Revoke grant
            </Button>
          </div>
        ) : (
          <p className="mt-3 text-sm">Resolve and revoke require operator:resolve.</p>
        )}
      </section>
    );
  }
  if (plugin.id === "hypermesh.models" || plugin.id === "hypermesh.aiuditor") {
    return (
      <section>
        <h1 className="text-xl font-semibold">{plugin.title}</h1>
        {plugin.id === "hypermesh.models" ? (
          <div className="mt-3 space-y-3 text-sm">
            <section>
              <h2 className="font-medium">Renter preference</h2>
              <p>model_name is read here. Support can clear it. This is not a suite edit.</p>
            </section>
            <section>
              <h2 className="font-medium">Hypermesh catalog</h2>
              <p>Certified classes and Full Model rows. Read only.</p>
            </section>
            <section>
              <h2 className="font-medium">AIuditor program</h2>
              <p>Suite members and class envelopes.</p>
            </section>
          </div>
        ) : (
          <p className="mt-3 text-sm">
            Meta, connections, inbox, policies, contracts, and violations for this tenant.
            Export has no prompt bodies.
          </p>
        )}
        {support ? (
          <Button type="button" className="mt-3" variant="outline">
            Record violation
          </Button>
        ) : null}
        {program ? (
          <Button type="button" className="mt-3">
            Edit suite membership
          </Button>
        ) : (
          <p className="mt-3 text-sm">Support cannot edit the cert suite.</p>
        )}
      </section>
    );
  }
  return <p>Unknown plugin</p>;
}
