import { describe, expect, it } from "vitest";
import { OPERATOR_PLUGINS, pluginById, pluginsFor } from "./plugins";

describe("public operator registry", () => {
  it("lists implemented plugins only and refuses undeclared networks", () => {
    expect(OPERATOR_PLUGINS.length).toBeGreaterThan(0);
    expect(OPERATOR_PLUGINS.every(plugin => plugin.network === "hypermesh" && plugin.kind === "builtin")).toBe(true);
    expect(pluginsFor("unregistered-network")).toEqual([]);
    expect(pluginById("unregistered-plugin")).toBeUndefined();
  });
});
