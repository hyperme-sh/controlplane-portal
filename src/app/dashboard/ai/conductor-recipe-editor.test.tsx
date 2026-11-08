import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ConductorRecipe } from "./conductor-recipe";

it("loads a task allowance, edits it, and omits it when cleared", async () => {
  const tier = { model: "coding", max_output_tokens: 16 };
  const recipe = { schema: "hypermesh.conductor.recipe.v1", cheap: tier, frontier: tier };
  const imported = JSON.stringify({ ...recipe, max_task_output_tokens: 48 });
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
    for (const value of ["96", ""]) {
      fireEvent.change(field, { target: { value } });
      fireEvent.click(screen.getByText("Download recipe"));
      const blob: Blob = download.mock.lastCall![0];
      const text = await new Promise(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsText(blob);
      });
      expect(JSON.parse(String(text))).toEqual(value ? { ...recipe, max_task_output_tokens: 96 } : recipe);
    }
  } finally {
    click.mockRestore();
    vi.unstubAllGlobals();
  }
});
