import {expect, it, vi} from "vitest";
import {checkoutStorageKey, openLeaseCheckout, paymentLabel, paymentPollDelay, stripeCheckoutUrl, type LeasePayment} from "./lease-checkout";
const row = {id:"00000000-0000-4000-8000-000000000001",status:"offered",payment_status:"pending",payment_currency:"usd",checkout_url:"https://checkout.stripe.com/c/pay/test"} as LeasePayment;
it("stores the original scoped lease before redirecting", () => {
  const events: string[] = [];
  openLeaseCheckout(row,"scope",{setItem:(key,id)=>events.push(`${key}:${id}`)}, url=>events.push(url));
  expect(events).toEqual([`scope:${row.id}`,row.checkout_url]);
  expect(checkoutStorageKey("t","o","u")).not.toBe(checkoutStorageKey("t","o","other"));
});
it("does not redirect if tab storage fails", () => {
  const navigate=vi.fn();
  expect(()=>openLeaseCheckout(row,"scope",{setItem:()=>{throw Error("storage unavailable");}},navigate)).toThrow();
  expect(navigate).not.toHaveBeenCalled();
});
it.each(["http://checkout.stripe.com/a","https://checkout.stripe.com.evil.test/a","https://user@checkout.stripe.com/a","https://checkout.stripe.com:444/a","https://evil.test/a","javascript:alert(1)"])("refuses untrusted redirect %s",url=>expect(()=>stripeCheckoutUrl(url)).toThrow());
it.each(["paid","expired","refunded"])("does not reopen nonpending %s",status=>expect(()=>openLeaseCheckout({...row,payment_status:status},"scope",sessionStorage,vi.fn())).toThrow());
it("only uses owner statuses and bounds polling",()=>{
  expect(paymentLabel(row)).toBe("Pending");
  expect(paymentLabel({...row,payment_status:"paid"})).toBe("Paid");
  expect(paymentLabel({...row,payment_status:"expired"})).toBe("Expired");
  expect(paymentPollDelay(0,row)).toBe(1000);
  expect(paymentPollDelay(7,row)).toBe(15000);
  expect(paymentPollDelay(8,row)).toBe(false);
  expect(paymentPollDelay(0,{...row,payment_status:"paid"})).toBe(false);
});

it("preserves a hosted checkout fragment on the trusted Stripe origin",()=>{
  const url="https://checkout.stripe.com/c/pay/session#checkout-state";
  expect(stripeCheckoutUrl(url)).toBe(url);
});
