import {cleanup, render, screen, fireEvent, waitFor} from "@testing-library/react";
import {afterEach, beforeEach, expect, it, vi} from "vitest";
import {CheckoutReturnPage} from "./return-page";
import {LeasePaymentPanel} from "../lease-payment";
import {checkoutStorageKey} from "@/lib/lease-checkout";
const state = vi.hoisted(()=>({scope:{tenantId:"t",organizationId:"o",subject:"u",enabled:true},row:{id:"00000000-0000-4000-8000-000000000001",status:"offered",payment_status:"pending",payment_currency:"usd",gross_cents:1234},error:false,refresh:vi.fn(),pay:vi.fn(),navigate:vi.fn()}));
vi.mock("@/lib/lease-checkout", async importOriginal => {
  const actual = await importOriginal<typeof import("@/lib/lease-checkout")>();
  return {...actual, openLeaseCheckout: (row: Parameters<typeof actual.openLeaseCheckout>[0], key: string, storage: Storage) => actual.openLeaseCheckout(row, key, storage, state.navigate)};
});
vi.mock("@/hooks/use-accounting",()=>({useAccountingCapabilities:()=>({scope:state.scope,data:{checkout:true}})}));
vi.mock("@/hooks/use-hypermesh",()=>({useHypermeshLeases:()=>({data:[state.row]})}));
vi.mock("@/hooks/use-lease-checkout",()=>({useLeaseCheckout:()=>({scope:state.scope,enabled:true,status:{data:state.row,isError:state.error,refetch:state.refresh},pay:{mutateAsync:state.pay}})}));
beforeEach(()=>{sessionStorage.clear();state.scope.subject="u";state.row.status="offered";state.row.payment_status="pending";state.error=false;state.refresh.mockClear();state.pay.mockReset();state.navigate.mockClear();});
afterEach(cleanup);
it("falls back to owner pending leases when this tab has no stored id",()=>{
  window.history.replaceState({},"","?checkout=success&paid=true");
  render(<CheckoutReturnPage/>);
  expect(screen.getByRole("link",{name:`Lease ${state.row.id}`})).toHaveAttribute("href",`/dashboard/hypermesh/renter/leases/${state.row.id}`);
  expect(screen.queryByText("Paid")).not.toBeInTheDocument();
});
it("reads the stored lease only within the current scope",()=>{
  sessionStorage.setItem(checkoutStorageKey("t","o","u"),state.row.id);
  const view=render(<CheckoutReturnPage/>);
  expect(screen.getByText("USD 12.34")).toBeInTheDocument();
  state.scope.subject="other";view.rerender(<CheckoutReturnPage/>);
  expect(screen.queryByText("USD 12.34")).not.toBeInTheDocument();
});
it.each([["pending","Pending"],["paid","Paid"],["expired","Expired"],["refunded","Refunded"]])("renders owner %s",(status,label)=>{
  state.row.payment_status=status;render(<LeasePaymentPanel leaseId={state.row.id}/>);
  expect(screen.getByRole("status")).toHaveTextContent(label);
  if(status!=="pending")expect(screen.queryByRole("button",{name:"Pay"})).not.toBeInTheDocument();
});
it("hides stale paid state after a failed status request and offers retry",()=>{
  state.row.payment_status="paid";state.error=true;render(<LeasePaymentPanel leaseId={state.row.id}/>);
  expect(screen.queryByText("Paid")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Retry payment status"}));expect(state.refresh).toHaveBeenCalledOnce();
});

it("Pay stores the original lease and redirects to the returned Stripe URL",async()=>{
  state.pay.mockResolvedValue({...state.row,checkout_url:"https://checkout.stripe.com/c/pay/session"});
  render(<LeasePaymentPanel leaseId={state.row.id}/>);
  fireEvent.click(screen.getByRole("button",{name:"Pay"}));
  await waitFor(()=>expect(state.navigate).toHaveBeenCalledWith("https://checkout.stripe.com/c/pay/session"));
  expect(sessionStorage.getItem(checkoutStorageKey("t","o","u"))).toBe(state.row.id);
  expect(state.pay).toHaveBeenCalledOnce();
});
it("renders a failed lease without calculating a refund",()=>{
  state.row.status="failed";render(<LeasePaymentPanel leaseId={state.row.id}/>);
  expect(screen.getByRole("status")).toHaveTextContent("Failed");
  expect(screen.queryByRole("button",{name:"Pay"})).not.toBeInTheDocument();
});
