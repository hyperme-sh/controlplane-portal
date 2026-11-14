import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ConductorRecipe } from "./conductor-recipe";

afterEach(cleanup);

it("imports, edits and clears tier context windows independently of the task allowance", async () => {
  const tier = { model: "coding", max_output_tokens: 16 };
  const recipe = { schema: "hypermesh.conductor.recipe.v1", cheap: tier, frontier: tier };
  const imported = JSON.stringify({ ...recipe, cheap: { ...tier, context_window_tokens: 4096 }, frontier: { ...tier, context_window_tokens: 8192 }, max_task_tokens: 128, max_task_output_tokens: 48 });
  const download = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL(blob: Blob) { download(blob); return "blob:test"; }
    static revokeObjectURL() {}
  });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  try {
    render(<ConductorRecipe />);
    fireEvent.change(screen.getByLabelText("Load recipe file"), {
      target: { files: [{ size: imported.length, text: async () => imported }] },
    });
    const field = screen.getByLabelText(/Maximum output tokens per task/);
    await waitFor(() => expect(field).toHaveValue("48"));
    const contextField = (tierName: string) => within(screen.getByRole("group", { name: tierName })).getByLabelText(/Context window/);
    expect(contextField("cheap tier")).toHaveValue("4096");
    expect(contextField("frontier tier")).toHaveValue("8192");
    fireEvent.change(contextField("cheap tier"), { target: { value: "" } });
    fireEvent.change(contextField("frontier tier"), { target: { value: "32768" } });
    const edited = { ...recipe, frontier: { ...tier, context_window_tokens: 32768 } };
    const combined = screen.getByLabelText(/Maximum combined tokens per task/);
    expect(combined).toHaveValue("128");
    for (const [value, total] of [["96", "256"], ["", "256"], ["96", ""]]) {
      fireEvent.change(combined, { target: { value: total } });
      fireEvent.change(field, { target: { value } });
      fireEvent.click(screen.getByText("Download recipe"));
      const blob: Blob = download.mock.lastCall![0];
      const text = await new Promise(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsText(blob);
      });
      expect(JSON.parse(String(text))).toEqual({ ...edited, ...(value && { max_task_output_tokens: 96 }), ...(total && { max_task_tokens: 256 }) });
    }
  } finally {
    click.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("loads required capabilities and preserves edits when a replacement is rejected", async () => {
  render(<ConductorRecipe />);
  const load = (value: unknown) => {
    const text = JSON.stringify(value);
    fireEvent.change(screen.getByLabelText("Load recipe file"), {
      target: { files: [{ size: text.length, text: async () => text }] },
    });
  };
  const tier = { model: "coding", max_output_tokens: 16 };
  load({ schema: "hypermesh.conductor.recipe.v1", cheap: { ...tier, required_capabilities: ["tools"] }, frontier: tier });
  const cheap = within(screen.getByRole("group", { name: "Required capabilities for cheap" }));
  const frontier = within(screen.getByRole("group", { name: "Required capabilities for frontier" }));
  await waitFor(() => expect(cheap.getByRole("checkbox", { name: "tools" })).toBeChecked());
  expect(frontier.getByRole("checkbox", { name: "tools" })).not.toBeChecked();
  fireEvent.click(cheap.getByRole("checkbox", { name: "image" }));
  load({ schema: "hypermesh.conductor.recipe.v1", cheap: { ...tier, required_capabilities: ["invented"] }, frontier: tier });
  await screen.findByRole("alert");
  expect(cheap.getByRole("checkbox", { name: "tools" })).toBeChecked();
  expect(cheap.getByRole("checkbox", { name: "image" })).toBeChecked();
  expect(frontier.getByRole("checkbox", { name: "image" })).not.toBeChecked();
});
