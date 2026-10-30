import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { PRODUCT_NAV_MANIFESTS } from "@/app/dashboard/product-nav";

const SRC = path.resolve(__dirname, "../..");
const APP = path.join(SRC, "app");

/** Files a product exposes to the console shell; each must stay inside its own product. */
const SHELL_FACING_FILES = ["nav-manifest.ts", "app-shell.tsx"];

const products = PRODUCT_NAV_MANIFESTS.map((m) => ({ id: m.id, dir: path.join(APP, m.basePath) }));

function importSpecifiers(source: string): string[] {
  const patterns = [
    /\b(?:import|export)\s[^;]*?\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  return patterns.flatMap((pattern) => [...source.matchAll(pattern)].map((match) => match[1]));
}

function resolveSpecifier(specifier: string, fromFile: string): string | null {
  if (specifier.startsWith("@/")) return path.join(SRC, specifier.slice(2));
  if (specifier.startsWith(".")) return path.resolve(path.dirname(fromFile), specifier);
  return null;
}

function ownerOf(target: string): string | null {
  const owner = products.find((p) => target === p.dir || target.startsWith(p.dir + path.sep));
  return owner?.id ?? null;
}

function crossProductImports(file: string, productId: string, source: string): string[] {
  return importSpecifiers(source).filter((specifier) => {
    const target = resolveSpecifier(specifier, file);
    const owner = target === null ? null : ownerOf(target);
    return owner !== null && owner !== productId;
  });
}

describe("product boundaries", () => {
  it("finds every import form the scan relies on", () => {
    const source = [
      'import { a } from "@/app/dashboard/hypermesh/role";',
      'import type { B } from "../hypermesh/brand-axes";',
      'export { c } from "@/app/dashboard/hypermesh/money";',
      'import "../hypermesh/hypermesh-instrument.css";',
      'const d = await import("@/app/dashboard/hypermesh/role");',
      'import {\n  e,\n  f,\n} from "@/lib/portal-grants";',
    ].join("\n");
    const file = path.join(APP, "dashboard/aiuditor/nav-manifest.ts");
    expect(crossProductImports(file, "aiuditor", source)).toEqual([
      "@/app/dashboard/hypermesh/role",
      "../hypermesh/brand-axes",
      "@/app/dashboard/hypermesh/money",
      "../hypermesh/hypermesh-instrument.css",
      "@/app/dashboard/hypermesh/role",
    ]);
  });

  it("registers a nav manifest inside every product directory", () => {
    expect(products.length).toBeGreaterThan(1);
    for (const product of products) {
      expect(existsSync(path.join(product.dir, "nav-manifest.ts")), product.id).toBe(true);
    }
  });

  it("keeps product nav manifests and page frames free of other products' code", () => {
    const violations: string[] = [];
    for (const product of products) {
      for (const name of SHELL_FACING_FILES) {
        const file = path.join(product.dir, name);
        if (!existsSync(file)) continue;
        for (const specifier of crossProductImports(file, product.id, readFileSync(file, "utf8"))) {
          violations.push(`${path.relative(SRC, file)} imports ${specifier}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
