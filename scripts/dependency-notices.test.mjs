import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { collect, noticeFailure } from "./dependency-notices.mjs";

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "portal-notices-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const source = path.join(root, "source"), runtime = path.join(root, "runtime");
  await fs.mkdir(source); await fs.mkdir(runtime);
  await fs.mkdir(path.join(source, "vendor/runtime-notices"), { recursive: true });
  await fs.writeFile(path.join(source, "vendor/runtime-notices/manifest.json"),
    JSON.stringify({ schema_version: 1, packages: [] }));
  const packages = { "": { name: "portal", version: "0.1.0" } };
  async function add(relative, notices = { LICENSE: "MIT fixture notice" }, retained = true) {
    const name = relative.split("node_modules/").at(-1);
    const metadata = { name, version: "1.0.0", license: "MIT" };
    const dir = path.join(source, relative);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "package.json"), JSON.stringify(metadata));
    for (const [name, text] of Object.entries(notices)) {
      await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
      await fs.writeFile(path.join(dir, name), text);
    }
    if (retained) {
      await fs.mkdir(path.join(runtime, relative), { recursive: true });
      await fs.writeFile(path.join(runtime, relative, "package.json"), JSON.stringify(metadata));
    }
    packages[relative] = { version: "1.0.0", resolved: "https://registry.npmjs.org/fixture.tgz", integrity: "sha512-fixture" };
    await fs.writeFile(path.join(source, "package-lock.json"), JSON.stringify({ lockfileVersion: 3, packages }));
  }
  return { root, source, runtime, add };
}

test("retains exact nested notices for runtime packages only and is repeatable", async t => {
  const f = await fixture(t);
  await f.add("node_modules/@scope/outer", { LICENSE: "outer", "dist/compiled/tool/LICENSE.txt": "bundled" });
  await f.add("node_modules/@scope/outer/node_modules/inner", { NOTICE: "inner" });
  await f.add("node_modules/dev-only", {}, false);
  const result = await collect(f.source, f.runtime);
  assert.equal(result.packages.length, 2);
  assert.equal(result.publication_allowed, false);
  assert.deepEqual(result.packages.map(p => p.unresolved), [[], []]);
  const rows = result.packages.flatMap(p => p.notices);
  assert.equal(rows.length, 3);
  for (const row of rows) {
    const text = await fs.readFile(path.join(f.runtime, "THIRD_PARTY_NOTICES", row.retained), "utf8");
    assert.ok(["outer", "bundled", "inner"].includes(text));
    assert.match(row.sha256, /^[a-f0-9]{64}$/);
  }
  assert.deepEqual(await collect(f.source, f.runtime), result);
});

test("missing declarations and texts remain unresolved", async t => {
  const f = await fixture(t); await f.add("node_modules/missing", {});
  await fs.writeFile(path.join(f.source, "node_modules/missing/package.json"), JSON.stringify({ name: "missing", version: "1.0.0" }));
  const result = await collect(f.source, f.runtime);
  assert.deepEqual(result.packages[0].unresolved, ["license-declaration-missing", "notice-text-missing"]);
  assert.equal(result.publication_allowed, false);
});

for (const where of ["source", "runtime"]) test(`refuses ${where} version drift`, async t => {
  const f = await fixture(t); await f.add("node_modules/pkg");
  await fs.writeFile(path.join(f[where], "node_modules/pkg/package.json"), JSON.stringify({ name: "pkg", version: "2.0.0" }));
  await assert.rejects(collect(f.source, f.runtime), /differs/);
  await assert.rejects(fs.stat(path.join(f.runtime, "THIRD_PARTY_NOTICES")), { code: "ENOENT" });
});

test("refuses unlisted runtime packages", async t => {
  const f = await fixture(t); await f.add("node_modules/pkg");
  await fs.mkdir(path.join(f.runtime, "node_modules/unlisted"));
  await assert.rejects(collect(f.source, f.runtime), /missing from lock/);
});

test("refuses linked notices and oversized texts without replacing a valid inventory", async t => {
  const f = await fixture(t); await f.add("node_modules/pkg");
  await collect(f.source, f.runtime);
  const before = await fs.readFile(path.join(f.runtime, "THIRD_PARTY_NOTICES/inventory.json"));
  await fs.writeFile(path.join(f.root, "private.txt"), "must not copy");
  const file = path.join(f.source, "node_modules/pkg/NOTICE");
  await fs.symlink(path.join(f.root, "private.txt"), file);
  await assert.rejects(collect(f.source, f.runtime), /link/);
  await fs.unlink(file); await fs.writeFile(file, Buffer.alloc(2 * 1024 * 1024 + 1));
  await assert.rejects(collect(f.source, f.runtime), /Invalid/);
  assert.deepEqual(await fs.readFile(path.join(f.runtime, "THIRD_PARTY_NOTICES/inventory.json")), before);
  assert.equal((await fs.readdir(f.runtime)).filter(n => n.startsWith(".notices-")).length, 0);
});

test("requires regular source files for dependency manifests", async t => {
  const f = await fixture(t);
  await f.add("node_modules/pkg");
  const lock = path.join(f.source, "package-lock.json");
  const moved = path.join(f.root, "outside.json");
  await fs.rename(lock, moved);
  await fs.symlink(moved, lock);
  await assert.rejects(collect(f.source, f.runtime), /link/);
});

test("refuses output links", async t => {
  const f = await fixture(t); await f.add("node_modules/pkg");
  await fs.symlink(f.source, path.join(f.runtime, "THIRD_PARTY_NOTICES"));
  await assert.rejects(collect(f.source, f.runtime), /output link/);
});


test("supplements exact packages, retains provenance, and keeps unresolved obligations", async t => {
  const f = await fixture(t); await f.add("node_modules/pkg", {});
  const sha = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
  const dir = path.join(f.source, "vendor/runtime-notices");
  await fs.writeFile(path.join(dir, "upstream.txt"), "Exact upstream text");
  const entry = { name: "pkg", version: "1.0.0", resolved: "https://registry.npmjs.org/fixture.tgz",
    integrity: "sha512-fixture", anchors: [{ path: "package.json",
      sha256: sha(await fs.readFile(path.join(f.source, "node_modules/pkg/package.json"))) }],
    notices: [], records: [{ file: "upstream.txt", sha256: sha("Exact upstream text"),
      source_url: "https://example.com/immutable-source" }], unresolved: ["copyright-unavailable"] };
  const save = () => fs.writeFile(path.join(dir, "manifest.json"),
    JSON.stringify({ schema_version: 1, packages: [entry] }));
  await save();
  const result = await collect(f.source, f.runtime);
  assert.deepEqual(result.packages[0].unresolved, ["copyright-unavailable", "notice-text-missing"]);
  assert.equal(await fs.readFile(path.join(f.runtime, "THIRD_PARTY_NOTICES",
    result.packages[0].records[0].retained), "utf8"), "Exact upstream text");
  entry.notices = entry.records; entry.records = [];
  await save();
  assert.deepEqual((await collect(f.source, f.runtime)).packages[0].unresolved, ["copyright-unavailable"]);
  const before = await fs.readFile(path.join(f.runtime, "THIRD_PARTY_NOTICES/inventory.json"));
  for (const [object, key, bad] of [[entry, "integrity", "sha512-changed"],
    [entry.anchors[0], "sha256", "0".repeat(64)], [entry.notices[0], "sha256", "0".repeat(64)],
    [entry.notices[0], "file", "../private.txt"]]) {
    const original = object[key]; object[key] = bad; await save();
    await assert.rejects(collect(f.source, f.runtime), /Supplemental|supplemental/);
    object[key] = original;
  }
  await save();
  await fs.unlink(path.join(dir, "upstream.txt"));
  await fs.symlink(path.join(f.source, "node_modules/pkg/package.json"), path.join(dir, "upstream.txt"));
  await assert.rejects(collect(f.source, f.runtime), /Invalid/);
  assert.deepEqual(await fs.readFile(path.join(f.runtime, "THIRD_PARTY_NOTICES/inventory.json")), before);
});

test("upstream supplements bind lock, package bytes and retained legal text", async t => {
  const { createHash } = await import("node:crypto");
  const hash = value => createHash("sha256").update(value).digest("hex");
  const f = await fixture(t); await f.add("node_modules/pkg", {});
  await fs.mkdir(path.join(f.source, "licenses"));
  const bytes = Buffer.from("Exact upstream legal text");
  await fs.writeFile(path.join(f.source, "licenses/LICENSE.txt"), bytes);
  const packageBytes = await fs.readFile(path.join(f.source, "node_modules/pkg/package.json"));
  const row = { package: "pkg", version: "1.0.0", resolved: "https://registry.npmjs.org/fixture.tgz", integrity: "sha512-fixture",
    source_revision: "a".repeat(40), source_repository: "owner/pkg", source_path: "LICENSE",
    license_file: "licenses/LICENSE.txt", license_sha256: hash(bytes), package_files: { "package.json": hash(packageBytes) } };
  const manifest = path.join(f.source, "licenses/dependency-supplements.json");
  async function write(value) { await fs.writeFile(manifest, JSON.stringify({ schema_version: 1, supplements: [value] })); }
  await write(row);
  const result = await collect(f.source, f.runtime);
  assert.deepEqual(result.packages[0].unresolved, []);
  assert.equal(result.packages[0].notices[0].revision, row.source_revision);
  for (const change of [{version:"2.0.0"},{integrity:"changed"},{license_sha256:"0".repeat(64)},
    {package_files:{"package.json":"0".repeat(64)}},{license_file:"../outside"}]) {
    await write({...row,...change}); await assert.rejects(collect(f.source,f.runtime));
  }
});

for (const [platform, count] of [["linux-x64", 9], ["linuxmusl-x64", 8]]) {
  test(`retains pinned ${platform} build inputs without clearing source obligations`, async t => {
    const f = await fixture(t); await f.add("node_modules/pkg", {});
    const vendor = new URL("../vendor/runtime-notices/", import.meta.url);
    const catalog = JSON.parse(await fs.readFile(new URL("manifest.json", vendor), "utf8"));
    const native = catalog.packages.find(p => p.name === `@img/sharp-libvips-${platform}`);
    const records = native.records.filter(r => r.file.includes("/build-inputs/"));
    assert.equal(records.length, count);
    const dir = path.join(f.source, "vendor/runtime-notices");
    for (const record of records) {
      assert.match(record.source_url, /ebb95f8add54eee8bed840e3fb587e4cbec857d7|3988223c7dfa4d22745d9392034b0117abef1446|9106011db93d701728ac2c9da50c9ab2c1bb5dc6/);
      const bytes = await fs.readFile(new URL(record.file, vendor));
      assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), record.sha256);
      await fs.mkdir(path.dirname(path.join(dir, record.file)), { recursive: true });
      await fs.writeFile(path.join(dir, record.file), bytes);
    }
    const metadata = await fs.readFile(path.join(f.source, "node_modules/pkg/package.json"));
    const entry = { ...native, name: "pkg", version: "1.0.0", resolved: "https://registry.npmjs.org/fixture.tgz",
      integrity: "sha512-fixture", anchors: [{ path: "package.json", sha256: crypto.createHash("sha256").update(metadata).digest("hex") }],
      records, notices: [] };
    await fs.writeFile(path.join(dir, "manifest.json"), JSON.stringify({ schema_version: 1, packages: [entry] }));
    const result = await collect(f.source, f.runtime);
    assert.equal(result.publication_allowed, false);
    assert.equal(result.packages[0].records.length, count);
    assert.ok(result.packages[0].unresolved.includes("mutable-libultrahdr-patch-build-input-unverified"));
    assert.ok(result.packages[0].unresolved.includes("lgpl-source-and-replacement-obligations-unverified"));
    for (const record of result.packages[0].records) {
      const bytes = await fs.readFile(path.join(f.runtime, "THIRD_PARTY_NOTICES", record.retained));
      assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), record.sha256);
    }
    await fs.writeFile(path.join(dir, records[0].file), "changed build input");
    await assert.rejects(collect(f.source, f.runtime), /Supplemental/);
});
}


for (const version of ["1.3.4", "1.3.5"]) test(`retains libvips ${version} component copyright texts and provenance`, async t => {
  const vendor = new URL("../vendor/runtime-notices/", import.meta.url);
  const prefix = `sharp-libvips-${version}/`;
  const provenance = JSON.parse(await fs.readFile(new URL(prefix + "components/provenance.json", vendor), "utf8"));
  const versions = await fs.readFile(new URL(prefix + "versions.properties", vendor), "utf8");
  const keys = { "zlib-ng": "ZLIB_NG", cgif: "CGIF", harfbuzz: "HARFBUZZ", highway: "HIGHWAY", libultrahdr: "UHDR", libffi: "FFI", libexif: "EXIF", libheif: "HEIF", libimagequant: "IMAGEQUANT", expat: "EXPAT", fribidi: "FRIBIDI", libarchive: "ARCHIVE", lcms: "LCMS", mozjpeg: "MOZJPEG", libpng: "PNG", freetype: "FREETYPE", "proxy-libintl": "PROXY_LIBINTL", glib: "GLIB", libxml2: "XML2", libwebp: "WEBP", pango: "PANGO", librsvg: "RSVG", aom: "AOM", cairo: "CAIRO", pixman: "PIXMAN", fontconfig: "FONTCONFIG", libtiff: "TIFF", libvips: "VIPS" };
  assert.equal(provenance.components.length, 28);
  assert.equal(Object.keys(keys).length, versions.trim().split("\n").length);
  const catalog = JSON.parse(await fs.readFile(new URL("manifest.json", vendor), "utf8"));
  const native = catalog.packages.find(p => p.name === "@img/sharp-libvips-linux-x64" && p.version === version);
  const f = await fixture(t); await f.add("node_modules/pkg", {});
  const dir = path.join(f.source, "vendor/runtime-notices");
  const notices = [];
  for (const component of provenance.components) {
    assert.ok(versions.split("\n").includes(`VERSION_${keys[component.component]}=${component.version}`));
    if (component.archive) {
      assert.match(component.archive.sha256, /^[a-f0-9]{64}$/);
      assert.ok(component.archive.size > 0);
      assert.ok(component.archive.url.includes(component.version));
    } else assert.match(component.revision, /^[a-f0-9]{40}$/);
    for (const text of component.texts) {
      if (component.archive) {
        assert.equal(text.source_url, component.archive.url);
        assert.ok(text.source_member && !text.source_member.split("/").includes(".."));
      } else assert.ok(text.source_url.startsWith(`https://raw.githubusercontent.com/${component.repository}/${component.revision}/`));
      assert.deepEqual(native.notices.find(n => n.file === text.file), text);
      const bytes = await fs.readFile(new URL(text.file, vendor));
      assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), text.sha256);
      await fs.mkdir(path.dirname(path.join(dir, text.file)), { recursive: true });
      await fs.writeFile(path.join(dir, text.file), bytes); notices.push(text);
    }
  }
  assert.equal(notices.length, 66);
  assert.equal(notices.filter(n => n.file.includes("/nested/")).length, 15);
  assert.ok(notices.some(n => n.file.endsWith("/nested/third_party/libwebm/PATENTS.TXT")));
  assert.ok(notices.some(n => n.file.endsWith("/nested/util/cairo-trace/COPYING-GPL-3")));
  const glib = provenance.components.find(c => c.component === "glib");
  const copying = await fs.readFile(new URL(glib.texts.find(n => n.file.endsWith("/COPYING")).file, vendor), "utf8");
  const referenced = "sharp-libvips-1.3.4/components/glib/" + copying.trim();
  assert.ok(glib.texts.some(n => n.file === referenced));
  assert.match(await fs.readFile(new URL(referenced, vendor), "utf8"), /GNU LESSER GENERAL PUBLIC LICENSE/);
  const metadata = await fs.readFile(path.join(f.source, "node_modules/pkg/package.json"));
  const entry = { ...native, name: "pkg", version: "1.0.0", resolved: "https://registry.npmjs.org/fixture.tgz",
    integrity: "sha512-fixture", anchors: [{ path: "package.json", sha256: crypto.createHash("sha256").update(metadata).digest("hex") }],
    notices, records: [] };
  await fs.writeFile(path.join(dir, "manifest.json"), JSON.stringify({ schema_version: 1, packages: [entry] }));
  const result = await collect(f.source, f.runtime);
  assert.equal(result.publication_allowed, false);
  assert.deepEqual(result.packages[0].unresolved, native.unresolved);
  for (const text of result.packages[0].notices) {
    const bytes = await fs.readFile(path.join(f.runtime, "THIRD_PARTY_NOTICES", text.retained));
    assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), text.sha256);
  }
  await fs.writeFile(path.join(dir, notices[0].file), "changed legal text");
  await assert.rejects(collect(f.source, f.runtime), /Supplemental/);
});


test("refuses to drop the supplemental Alpine libvips notices", async t => {
  const f = await fixture(t);
  await f.add("node_modules/@img/sharp-libvips-linuxmusl-x64");
  await assert.rejects(collect(f.source, f.runtime), /Missing supplemental notices/);
});

test("notice failure output retains fixed checks without native error details", async t => {
  const { source, runtime } = await fixture(t);
  await fs.writeFile(path.join(source, "package-lock.json"), "{}");
  await assert.rejects(collect(source, runtime), error => noticeFailure(error) === "Complete npm lock required");
  assert.equal(noticeFailure(new Error("private path")), "Inspect the locked source boundary");
  assert.equal(noticeFailure({ code: "ENOENT", message: "private path" }), "Required notice input missing");
});

test("the collector selects exact versions and refuses missing or duplicate versions", async t => {
  const f = await fixture(t);
  await f.add("node_modules/pkg", {});
  const bytes = await fs.readFile(path.join(f.source, "node_modules/pkg/package.json"));
  const entry = { name: "pkg", version: "1.0.0", resolved: "https://registry.npmjs.org/fixture.tgz",
    integrity: "sha512-fixture", anchors: [{ path: "package.json",
      sha256: crypto.createHash("sha256").update(bytes).digest("hex") }],
    notices: [], records: [], unresolved: ["selected-version"] };
  const other = { ...entry, version: "2.0.0", unresolved: ["other-version"] };
  const save = packages => fs.writeFile(path.join(f.source, "vendor/runtime-notices/manifest.json"),
    JSON.stringify({ schema_version: 1, packages }));
  await save([other, entry]);
  const result = await collect(f.source, f.runtime);
  assert.deepEqual(result.packages[0].unresolved, ["selected-version", "notice-text-missing"]);
  await save([other]);
  await assert.rejects(collect(f.source, f.runtime), /Supplemental lock differs/);
  await save([entry, entry]);
  await assert.rejects(collect(f.source, f.runtime), /Invalid supplemental package/);
});

test("all locked copies of supplemented packages have matching retained records", async () => {
  const vendor = new URL("../vendor/runtime-notices/", import.meta.url);
  const { packages } = JSON.parse(await fs.readFile(new URL("../package-lock.json", import.meta.url), "utf8"));
  const catalog = JSON.parse(await fs.readFile(new URL("manifest.json", vendor), "utf8"));
  for (const name of new Set(catalog.packages.map(entry => entry.name))) {
    const copies = Object.entries(packages).filter(([key]) =>
      key === "node_modules/" + name || key.endsWith("/node_modules/" + name));
    assert.ok(copies.length, name);
    for (const [key, locked] of copies) {
      const matches = catalog.packages.filter(entry => entry.name === name && entry.version === locked.version);
      assert.equal(matches.length, 1, key);
      const [entry] = matches;
      assert.equal(entry.integrity, locked.integrity, key);
      assert.equal(entry.resolved, locked.resolved, key);
      for (const item of [...entry.records, ...entry.notices]) {
        const bytes = await fs.readFile(new URL(item.file, vendor));
        assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), item.sha256, item.file);
      }
    }
  }
});
