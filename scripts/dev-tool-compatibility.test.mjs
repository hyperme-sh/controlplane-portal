import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const require = createRequire(import.meta.url);
const nextRequire = createRequire(require.resolve("eslint-config-next"));
const parser = nextRequire("@typescript-eslint/parser");
const shadcnRequire = createRequire(require.resolve("shadcn"));
const { Project } = shadcnRequire("ts-morph");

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

test("shadcn's ts-morph dependency preserves recursive and excluded source globs", () => {
  const project = new Project({ useInMemoryFileSystem: true });
  project.createSourceFile("/src/one.ts", "export const one = 1;");
  project.createSourceFile("/src/nested/two.ts", "export const two = 2;");
  project.createSourceFile("/excluded/three.ts", "export const three = 3;");
  assert.deepEqual(project.getSourceFiles("/src/**/*.ts").map(file => file.getFilePath()).sort(),
    ["/src/nested/two.ts", "/src/one.ts"]);
  assert.deepEqual(project.getSourceFiles(["/src/**/*.ts", "!/src/nested/**"]).map(file => file.getFilePath()),
    ["/src/one.ts"]);
});
