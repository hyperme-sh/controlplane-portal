import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

it("associates export errors with the field and preserves edits", () => {
  render(<ConductorRecipe />);
  const cheap = within(screen.getByRole("group", { name: "cheap tier" }));
  const model = cheap.getByLabelText("Model ID");
  fireEvent.click(screen.getByText("Download recipe"));
  expect(model).toHaveAttribute("aria-invalid", "true");
  expect(model).toHaveAccessibleDescription(/configured model ID/);
  expect(screen.getByRole("alert")).toHaveAttribute("id", "cheap-model-error");
  fireEvent.change(model, { target: { value: "my-edited-model" } });
  expect(model).not.toHaveAttribute("aria-invalid");
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.change(screen.getByLabelText(/Maximum combined tokens per task/), { target: { value: "1.5" } });
  fireEvent.click(screen.getByText("Download recipe"));
  expect(screen.getByLabelText(/Maximum combined tokens per task/)).toHaveAccessibleDescription(/whole number/);
  expect(model).toHaveValue("my-edited-model");
});

it("discards an older import after a later import or an edit", async () => {
  render(<ConductorRecipe />);
  const tier = { model: "newest", max_output_tokens: 16 };
  const recipe = JSON.stringify({ schema: "hypermesh.conductor.recipe.v1", cheap: tier, frontier: tier });
  let finishOld!: (text: string) => void;
  const old = new Promise<string>(resolve => { finishOld = resolve; });
  const input = screen.getByLabelText("Load recipe file");
  fireEvent.change(input, { target: { files: [{ size: 100, text: () => old }] } });
  fireEvent.change(input, { target: { files: [{ size: recipe.length, text: async () => recipe }] } });
  const model = within(screen.getByRole("group", { name: "cheap tier" })).getByLabelText("Model ID");
  await waitFor(() => expect(model).toHaveValue("newest"));
  await act(async () => { finishOld("invalid older file"); });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(model).toHaveValue("newest");

  let finishPending!: (text: string) => void;
  const pending = new Promise<string>(resolve => { finishPending = resolve; });
  fireEvent.change(input, { target: { files: [{ size: recipe.length, text: () => pending }] } });
  fireEvent.change(model, { target: { value: "keep-my-edit" } });
  await act(async () => { finishPending(recipe); });
  expect(model).toHaveValue("keep-my-edit");
});

it.each(["cheap", "frontier"] as const)("round trips a %s-only import and preserves toggled edits", async tierName => {
  const other = tierName === "cheap" ? "frontier" : "cheap";
  const settings = { model: "single-model", max_output_tokens: 32, context_window_tokens: 1024, required_capabilities: ["tools"] };
  const value = { schema: "hypermesh.conductor.recipe.v1", [tierName]: settings,
    max_task_output_tokens: 64, max_task_tokens: 2048 };
  const downloads = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL(blob: Blob) { downloads(blob); return "blob:test"; }
    static revokeObjectURL() {}
  });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  try {
    render(<ConductorRecipe />);
    const input = screen.getByLabelText("Load recipe file");
    const text = JSON.stringify(value);
    fireEvent.change(input, { target: { files: [{ size: text.length, text: async () => text }] } });
    const group = within(screen.getByRole("group", { name: tierName + " tier" }));
    await waitFor(() => expect(group.getByLabelText("Model ID")).toHaveValue("single-model"));
    expect(screen.getByLabelText("Include " + other + " tier")).not.toBeChecked();
    expect(within(screen.getByRole("group", { name: other + " tier" })).getByLabelText("Model ID")).toBeDisabled();
    const download = async () => {
      fireEvent.click(screen.getByText("Download recipe"));
      const blob: Blob = downloads.mock.lastCall![0];
      return JSON.parse(await new Promise<string>(resolve => {
        const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.readAsText(blob);
      }));
    };
    expect(await download()).toEqual(value);
    fireEvent.change(group.getByLabelText("Model ID"), { target: { value: "preserved" } });
    const include = screen.getByLabelText("Include " + tierName + " tier");
    fireEvent.click(include);
    fireEvent.click(screen.getByText("Download recipe"));
    expect(downloads).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Include at least one configured tier");
    expect(screen.getByRole("group", { name: "Included tiers" })).toHaveAttribute("aria-invalid", "true");
    fireEvent.click(include);
    expect(group.getByLabelText("Model ID")).toHaveValue("preserved");
    expect(screen.queryByRole("alert")).toBeNull();

    let finish!: (text: string) => void;
    const pending = new Promise<string>(resolve => { finish = resolve; });
    fireEvent.change(input, { target: { files: [{ size: text.length, text: () => pending }] } });
    fireEvent.click(screen.getByLabelText("Include " + other + " tier"));
    await act(async () => finish(text));
    expect(screen.getByLabelText("Include " + other + " tier")).toBeChecked();
    expect(group.getByLabelText("Model ID")).toHaveValue("preserved");
    fireEvent.click(screen.getByLabelText("Include " + other + " tier"));
    const invalid = JSON.stringify({ ...value, [tierName]: null });
    fireEvent.change(input, { target: { files: [{ size: invalid.length, text: async () => invalid }] } });
    await screen.findByRole("alert");
    expect(include).toBeChecked();
    expect(screen.getByLabelText("Include " + other + " tier")).not.toBeChecked();
    expect(group.getByLabelText("Model ID")).toHaveValue("preserved");
    expect(await download()).toEqual({ ...value, [tierName]: { ...settings, model: "preserved" } });
  } finally { click.mockRestore(); vi.unstubAllGlobals(); }
});
