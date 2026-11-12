import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AccountingOverview, HostedAccountingEntry } from "./accounting-overview";
const state=vi.hoisted(()=>({amount:"500",enabled:true,error:false,units:["tokens","milliseconds"],operations:["balance"],checkout:false,module:undefined as string|undefined}));
vi.mock("@/hooks/use-accounting",()=>{
 const capabilities=()=>({scope:{enabled:state.enabled},isError:state.error,data:state.error?undefined:{units:state.units,operations:state.operations,checkout:state.checkout,hosted_module:state.module},refetch:vi.fn()});
 return {useAccountingCapabilities:capabilities,useAccountingBalances:()=>({capabilities:capabilities(),isError:state.error,refetch:vi.fn(),data:state.units.map(unit=>({available:{unit,amount:unit==="tokens"?state.amount:"7200000"},reserved:{unit,amount:"0"},consumed:{unit,amount:unit==="tokens"?"20":"3600000"}}))})};
});
afterEach(()=>{cleanup();Object.assign(state,{amount:"500",enabled:true,error:false,units:["tokens","milliseconds"],operations:["balance"],checkout:false,module:undefined});});
it.each([["internal","500"],["none","9223372036854775807"],["http","1200"]])("renders the %s quota view",(_mode,amount)=>{
 state.amount=amount;
 render(<AccountingOverview />);expect(screen.getByText(amount)).toBeInTheDocument();expect(screen.getByText("2 h")).toBeInTheDocument();expect(screen.getByText("1 h")).toBeInTheDocument();
});
it("hides stale quotas after losing the selected organization",()=>{
 const view=render(<AccountingOverview />);state.enabled=false;view.rerender(<AccountingOverview />);
 expect(screen.queryByRole("table")).not.toBeInTheDocument();expect(screen.getByText(/Select an authorized organization/)).toBeInTheDocument();
});
it("shows backend outage without retained quota",()=>{
 const view=render(<AccountingOverview />);state.error=true;view.rerender(<AccountingOverview />);
 expect(screen.queryByRole("table")).not.toBeInTheDocument();expect(screen.getByRole("alert")).toHaveTextContent("Quotas are unavailable");
});
it("does not spin forever when an older peer does not support balances",()=>{
 state.operations=[];render(<AccountingOverview />);expect(screen.getByText(/not supported/)).toBeInTheDocument();
});
it("requires both checkout capability and a deployment module",()=>{
 state.module="https://hosted.test/payments";const view=render(<HostedAccountingEntry title="Payouts" />);
 expect(screen.queryByRole("link")).not.toBeInTheDocument();state.checkout=true;view.rerender(<HostedAccountingEntry title="Payouts" />);
 expect(screen.getByRole("link",{name:"Open hosted payments"})).toHaveAttribute("href",state.module);
 state.module=undefined;view.rerender(<HostedAccountingEntry title="Payouts" />);expect(screen.queryByRole("link")).not.toBeInTheDocument();
});
it("does not offer payouts when a checkout-only peer lacks settlement",()=>{
 state.checkout=true;state.module="https://hosted.test/payments";
 const view=render(<HostedAccountingEntry title="Payouts" operation="settle" />);
 expect(screen.queryByRole("link")).not.toBeInTheDocument();
 state.operations.push("settle");view.rerender(<HostedAccountingEntry title="Payouts" operation="settle" />);
 expect(screen.getByRole("link",{name:"Open hosted payments"})).toBeInTheDocument();
});
