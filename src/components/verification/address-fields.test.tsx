import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AddressFields, emptyUSAddress } from "./address-fields";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/verification", () => ({ verificationRequest: request }));
beforeEach(() => request.mockReset());
function Form() {
  const [address, setAddress] = useState({ ...emptyUSAddress, line1: "1 Main" });
  return <AddressFields original="original" value={address} onChange={setAddress} />;
}
test("Radar selection fills editable fields", async () => {
  request.mockResolvedValue({ suggestions: [{ ...emptyUSAddress, line1: "1 MAIN ST", city: "Albany", state: "NY", postal_code: "12207" }] });
  render(<Form />);
  fireEvent.click(screen.getByText("Find address suggestions"));
  fireEvent.click(await screen.findByText("1 MAIN ST, Albany, NY 12207"));
  expect(screen.getByLabelText("City")).toHaveValue("Albany");
  expect(request).toHaveBeenCalledWith("original", "addresses/autocomplete", { query: "1 Main", country: "US" });
});
test("manual edits discard an in-flight suggestion", async () => {
  let resolve!: (value: unknown) => void;
  request.mockReturnValue(new Promise(value => { resolve = value; }));
  render(<Form />);
  fireEvent.click(screen.getByText("Find address suggestions"));
  fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "2 New St" } });
  resolve({ suggestions: [{ ...emptyUSAddress, line1: "OLD ADDRESS" }] });
  await Promise.resolve();
  expect(screen.getByLabelText("Street address")).toHaveValue("2 New St");
  expect(screen.queryByText(/OLD ADDRESS/)).toBeNull();
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
