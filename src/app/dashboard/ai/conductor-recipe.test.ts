import { describe, expect, it } from "vitest";
import { parseRecipe } from "./conductor-recipe";

const tier = { model: "local-small", max_output_tokens: 256 };
const recipe = { schema: "hypermesh.conductor.recipe.v1", cheap: tier, frontier: tier };
describe("Conductor recipe import", () => {
  it("preserves the model IDs and output budgets", () => {
    expect(parseRecipe(JSON.stringify(recipe))).toEqual(recipe);
  });
  it.each([1, 2147483647])("preserves task output limit %s", limit => {
    const bounded = { ...recipe, max_task_output_tokens: limit };
    expect(parseRecipe(JSON.stringify(bounded))).toEqual(bounded);
  });
  it.each([null, "32", 0, -1, 1.5, 2147483648])("rejects invalid task output limit %s", limit => {
    expect(() => parseRecipe(JSON.stringify({ ...recipe, max_task_output_tokens: limit }))).toThrow(/task/);
  });
  it.each([null, "32", 0, -1, 1.5, 2147483648])("rejects invalid frontier context window %s", limit => {
    expect(() => parseRecipe(JSON.stringify({ ...recipe, frontier: { ...tier, context_window_tokens: limit } }))).toThrow(/context window.*frontier/);
  });
  it.each([null, "32", 0, -1, 1.5, 2147483648])("rejects invalid combined budget %s", limit => {
    expect(() => parseRecipe(JSON.stringify({ ...recipe, max_task_tokens: limit }))).toThrow(/combined token limit/);
  });
  it.each([1, 2147483647])("accepts combined budget %s", limit => {
    expect(parseRecipe(JSON.stringify({ ...recipe, max_task_tokens: limit })).max_task_tokens).toBe(limit);
  });
  it("refuses unsupported policy fields instead of silently dropping them", () => {
    expect(() => parseRecipe(JSON.stringify({ ...recipe, task_budget: 10 }))).toThrow();
  });
  it.each([0, 1.5, 2147483648])("rejects invalid token limit %s", value => {
    expect(() => parseRecipe(JSON.stringify({ ...recipe, cheap: { ...tier, max_output_tokens: value } }))).toThrow(/cheap/);
  });
});

it("preserves Conductor required capabilities without claiming they are verified", () => {
  const value = { ...recipe, cheap: { ...tier, required_capabilities: ["tools", "structured_output"] } };
  expect(parseRecipe(JSON.stringify(value))).toEqual(value);
});
it.each(["tools", ["invented"], [1], {}])("rejects malformed capabilities %s", required_capabilities => {
  expect(() => parseRecipe(JSON.stringify({ ...recipe, cheap: { ...tier, required_capabilities } }))).toThrow(/capabilities.*cheap/);
});

it.each(["cheap", "frontier"])("preserves a %s-only recipe without inventing a second tier", name => {
  const value = { schema: recipe.schema, [name]: { ...tier, required_capabilities: ["tools"] }, max_task_tokens: 2048 };
  expect(parseRecipe(JSON.stringify(value))).toEqual(value);
});

it("rejects a recipe with neither tier", () => {
  expect(() => parseRecipe(JSON.stringify({ schema: recipe.schema }))).toThrow(/at least one/);
});

it.each([null, {}, [], "disabled", { model: "", max_output_tokens: 1 }])(
  "does not treat an invalid included tier as omitted: %s", cheap => {
    expect(() => parseRecipe(JSON.stringify({ ...recipe, cheap }))).toThrow(/cheap/);
  });
