"use client";

import { useState } from "react";

import { formatUsdcFromAtoms } from "@/app/dashboard/hypermesh/money";
import {
  type AiuditorAllocation,
  useAllocateCatalogService,
  useAiuditorCatalog,
  useCreateCatalogService,
} from "@/hooks/use-aiuditor-catalog";
import { useSettleUsdcTestCredit } from "@/hooks/use-payments";
import { usePortalControls } from "@/hooks/use-portal-controls";

/** USDC payment for a lease a host grant just opened. */
function AllocationUsdcPayment({ allocation }: { allocation: AiuditorAllocation }) {
  const settle = useSettleUsdcTestCredit();
  const billingRecordId = allocation.billing_record_id;
  if (!billingRecordId) return null;
  const amount = formatUsdcFromAtoms(allocation.payment_amount_atoms);
  if (settle.isSuccess) {
    return (
      <p className="hm-muted mt-2 text-sm" role="status">
        Paid{amount ? ` ${amount}` : ""} for lease {allocation.lease_id}.
      </p>
    );
  }
  return (
    <div className="mt-2" data-testid="aiuditor-allocation-payment">
      <p className="text-sm">
        Lease {allocation.lease_id} starts after its USDC payment of {amount ?? "—"}.
      </p>
      {allocation.payment_test_credit_available ? (
        <button
          type="button"
          className="hm-btn"
          disabled={settle.isPending}
          onClick={() => settle.mutate(billingRecordId)}
        >
          Pay with test USDC credit
        </button>
      ) : (
        <p className="hm-muted text-sm">
          USDC deposit payment is not open on this plane yet. The lease stays
          offered until it is paid.
        </p>
      )}
    </div>
  );
}

export function AiuditorServicesPage() {
  const { data: controls } = usePortalControls();
  const allowed = Boolean(
    controls?.org_admin || controls?.can_use_ir_door || controls?.can_export_ir_receipts
  );
  const catalog = useAiuditorCatalog(allowed);
  const create = useCreateCatalogService();
  const allocate = useAllocateCatalogService();
  const rows = catalog.data ?? [];
  const [title, setTitle] = useState("");
  const [backend, setBackend] = useState("hypermesh_class");
  const [pin, setPin] = useState("");
  const [renter, setRenter] = useState("");

  return (
    <div className="space-y-6">
      <header>
        <h1>Services</h1>
        <p className="hm-muted mt-1 text-sm">
          AIuditor catalog. A row names a Hypermesh P1 class, a Hypermesh P2
          catalog id, or a provider connection. TURN, oracles, and payments stay
          siblings until they cite the same Contract. They are not backends.
        </p>
      </header>
      {!allowed ? (
        <p className="hm-muted text-sm">Services need an AIuditor grant.</p>
      ) : (
        <>
          <section className="hm-panel" aria-labelledby="hm-aiuditor-service-add">
            <h2 id="hm-aiuditor-service-add">Add service</h2>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="hm-aiuditor-service-title">Title</label>
                <input
                  id="hm-aiuditor-service-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="hm-aiuditor-service-backend">Backend</label>
                <select
                  id="hm-aiuditor-service-backend"
                  value={backend}
                  onChange={(e) => setBackend(e.target.value)}
                >
                  <option value="hypermesh_class">hypermesh_class</option>
                  <option value="hypermesh_catalog">hypermesh_catalog</option>
                  <option value="provider">provider</option>
                </select>
              </div>
              <div>
                <label htmlFor="hm-aiuditor-service-pin">
                  {backend === "provider"
                    ? "Connection"
                    : backend === "hypermesh_catalog"
                      ? "Catalog id"
                      : "Class id"}
                </label>
                <input
                  id="hm-aiuditor-service-pin"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="hm-btn"
                disabled={create.isPending || !title || !pin}
                onClick={() =>
                  create.mutate({
                    title: title.trim(),
                    backend,
                    ...(backend === "hypermesh_class"
                      ? { class_id: pin.trim() }
                      : backend === "hypermesh_catalog"
                        ? { catalog_id: pin.trim() }
                        : { connection_id: pin.trim() }),
                  })
                }
              >
                Add service
              </button>
            </div>
            <div className="mt-3">
              <label htmlFor="hm-aiuditor-service-renter">Renter</label>
              <input
                id="hm-aiuditor-service-renter"
                value={renter}
                onChange={(e) => setRenter(e.target.value)}
              />
            </div>
            {allocate.data ? (
              <>
                <p className="hm-muted mt-2 text-sm">
                  Signed {allocate.data.contract.id}
                </p>
                <AllocationUsdcPayment
                  key={allocate.data.billing_record_id ?? allocate.data.contract.id}
                  allocation={allocate.data}
                />
              </>
            ) : null}
          </section>
          <section className="hm-panel" aria-labelledby="hm-aiuditor-service-list">
            <h2 id="hm-aiuditor-service-list">Leasable services</h2>
            {catalog.isLoading ? (
              <p className="hm-muted text-sm">Loading services</p>
            ) : rows.length === 0 ? (
              <p className="hm-muted text-sm">No services.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Backend</th>
                    <th>Pin</th>
                    <th>Grant</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td>{row.title}</td>
                      <td>{row.backend}</td>
                      <td>
                        {row.class_id ?? row.catalog_id ?? row.connection_id ?? "—"}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="hm-btn"
                          disabled={allocate.isPending || !renter.trim()}
                          onClick={() =>
                            allocate.mutate({
                              serviceId: row.id,
                              renter: renter.trim(),
                            })
                          }
                        >
                          Allocate
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </div>
  );
}
