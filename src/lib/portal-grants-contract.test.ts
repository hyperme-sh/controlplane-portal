// Transferred from Panopticon d6d9541b72db2eb3f86cb8aedc071794eba116e3
// core/auth-service/tests/test_enrollment.py; realm checks belong to Keycloak.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";

test("portal grants preserve administrative exclusion from host flows", () => {
  const role = readFileSync(resolve("src/app/dashboard/hypermesh/role.ts"), "utf8");
  const grants = readFileSync(resolve("src/lib/portal-grants.ts"), "utf8");
  expect(role).toContain('from "@/lib/portal-grants"');
  expect(grants).toContain("export function portalGrantsFromControls(");
  expect(role + grants).not.toContain("sessionRoleFromControls");
  expect(grants).toContain('admin: Boolean(controls?.org_admin) || names.includes("admin")');
  expect(role).toContain("if (portalGrantsFromControls(controls).admin) return false;");
  expect(role).toContain("if (grants.admin) return false;");
  expect(role).toContain("return !grants.admin && grants.host;");
});
