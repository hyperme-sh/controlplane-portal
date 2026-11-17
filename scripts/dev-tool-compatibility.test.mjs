import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const require = createRequire(import.meta.url);
const nextRequire = createRequire(require.resolve("eslint-config-next"));
const parser = nextRequire("@typescript-eslint/parser");

test("TypeScript ESLint project service matches a permitted default-project file", () => {
  const root = mkdtempSync(path.join(tmpdir(), "portal-eslint-"));
  try {
    writeFileSync(path.join(root, "tsconfig.json"), JSON.stringify({ include: ["src/**/*.ts"] }));
    const filePath = path.join(root, "tooling.ts");
    const code = "const value: number = 1;\n";
    writeFileSync(filePath, code);
    const result = parser.parseForESLint(code, {
      filePath,
      tsconfigRootDir: root,
      projectService: { allowDefaultProject: ["tooling.ts"] },
    });
    assert.ok(result.services.program);
    assert.ok(result.services.program.getSourceFile(filePath));
    assert.equal(result.ast.body[0].type, "VariableDeclaration");
    assert.throws(() => parser.parseForESLint(code, {
      filePath: path.join(root, "blocked.ts"),
      tsconfigRootDir: root,
      projectService: { allowDefaultProject: ["tooling.ts"] },
    }), /not found|not included/i);
  } finally {
    parser.clearCaches();
    rmSync(root, { recursive: true, force: true });
  }
});

// Product validation may complete while the enforced security gate stays failed.
test("dependency audit remains mandatory before runtime publication", () => {
  for (const name of ["portal.yml", "preparation.yml"]) {
    const source = readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), "utf8");
    const audit = "      - run: node scripts/dependency-audit.mjs --allow-dev-picomatch-until-2026-11-24";
    assert.equal(source.split(audit).length, 2);
    assert.ok(source.indexOf(audit) > source.indexOf("bash scripts/qualify-ci-image.sh"));
    assert.ok(!source.includes("continue-on-error"));
    if (name === "portal.yml") {
      assert.ok(source.indexOf(audit) < source.indexOf("- name: Publish exact tested distribution to GHCR"));
      assert.ok(source.includes("needs: portal"));
    }
  }
});
