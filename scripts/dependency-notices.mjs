import { constants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";

const digest = data => crypto.createHash("sha256").update(data).digest("hex");
const noticeName = /^(?:licen[cs]e|notice|copying|copyright)(?:$|[._-])/i;
const inside = (root, target) => target === root || target.startsWith(root + path.sep);

// Only fixed collector messages may reach build logs. Native errors can include paths.
class NoticeError extends Error {}

export function noticeFailure(error) {
  if (error instanceof NoticeError) return error.message;
  if (error?.code === "ENOENT") return "Required notice input missing";
  return "Inspect the locked source boundary";
}

export async function collect(source, standalone) {
  source = await fs.realpath(source);
  standalone = await fs.realpath(standalone);
  const lock = JSON.parse(await checked(path.join(source, "package-lock.json")));
  if (lock.lockfileVersion !== 3 || !lock.packages) throw new NoticeError("Complete npm lock required");
  const manifest = await checked(path.join(source, "licenses/dependency-supplements.json"))
    .catch(e => { if (e.code !== "ENOENT") throw e; });
  const supplements = manifest ? JSON.parse(manifest) : { schema_version: 1, supplements: [] };
  if (supplements.schema_version !== 1 || !Array.isArray(supplements.supplements)) throw new NoticeError("Invalid notice supplements");
  const output = path.join(standalone, "THIRD_PARTY_NOTICES");
  const previous = await fs.lstat(output).catch(e => { if (e.code !== "ENOENT") throw e; });
  if (previous?.isSymbolicLink()) throw new NoticeError("Notice output link refused");
  const staging = await fs.mkdtemp(path.join(standalone, ".notices-"));
  const packages = [];
  let visited = 0, totalBytes = 0;
  async function checked(file, limit = 2 * 1024 * 1024) {
    if (!inside(source, await fs.realpath(path.dirname(file)))) throw new NoticeError("Dependency path escapes source");
    const handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
      .catch(error => {
        if (error.code === "ELOOP") throw new NoticeError("Invalid dependency notice file link", { cause: error });
        throw error;
      });
    try {
      const opened = process.platform === "linux" ? `/proc/self/fd/${handle.fd}` : file;
      if (!inside(source, await fs.realpath(opened))) throw new NoticeError("Dependency path escapes source");
      const stat = await handle.stat({ bigint: true });
      const entry = await fs.lstat(file, { bigint: true });
      if (!stat.isFile() || !entry.isFile() || entry.dev !== stat.dev || entry.ino !== stat.ino ||
          stat.size > BigInt(limit)) throw new NoticeError("Invalid dependency notice file");

      const bytes = Buffer.alloc(Number(stat.size) + 1);
      let length = 0;
      while (length < bytes.length) {
        const { bytesRead } = await handle.read(bytes, length, bytes.length - length, null);
        if (!bytesRead) break;
        length += bytesRead;
      }
      if (BigInt(length) !== stat.size) throw new NoticeError("Dependency notice changed during read");
      return bytes.subarray(0, length);
    } finally {
      await handle.close();
    }
  }
  function safeRelative(value) {
    if (typeof value !== "string" || !value || value.includes("\\") ||
        path.isAbsolute(value) || value.split("/").some(p => !p || p === "." || p === ".."))
      throw new NoticeError("Invalid supplemental path");
    return value;
  }
  async function supplement(root, id, entry, notices, records) {
    for (const anchor of entry.anchors) {
      const bytes = await checked(path.join(root, safeRelative(anchor.path)), 64 * 1024 * 1024);
      if (digest(bytes) !== anchor.sha256) throw new NoticeError("Supplemental package anchor differs");
    }
    for (const [items, destination] of [[entry.notices, notices], [entry.records, records]]) {
      for (const item of items) {
        const relative = safeRelative(item.file);
        if (typeof item.source_url !== "string" || !item.source_url.startsWith("https://"))
          throw new NoticeError("Missing supplemental source URL");
        const bytes = await checked(path.join(source, "vendor/runtime-notices", relative));
        if (digest(bytes) !== item.sha256) throw new NoticeError("Supplemental file hash differs");
        if ((totalBytes += bytes.length) > 64 * 1024 * 1024) throw new NoticeError("Notice byte budget exceeded");
        const target = `packages/${id}/supplemental/${relative}`;
        await fs.mkdir(path.dirname(path.join(staging, target)), { recursive: true });
        await fs.writeFile(path.join(staging, target), bytes);
        destination.push({ ...item, retained: target, bytes: bytes.length });
      }
    }
  }
  async function walk(dir, root, id, notices) {
    for (const entry of (await fs.readdir(dir, { withFileTypes: true })).sort((a,b) => a.name.localeCompare(b.name))) {
      if (++visited > 200000) throw new NoticeError("Notice traversal budget exceeded");
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      const file = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        if (noticeName.test(entry.name)) throw new NoticeError("Notice link requires review");
        continue;
      }
      if (entry.isDirectory()) await walk(file, root, id, notices);
      else if (noticeName.test(entry.name)) {
        const bytes = await checked(file);
        if ((totalBytes += bytes.length) > 64 * 1024 * 1024) throw new NoticeError("Notice byte budget exceeded");
        const relative = path.relative(root, file).split(path.sep).join("/");
        const target = `packages/${id}/${relative}`;
        await fs.mkdir(path.dirname(path.join(staging, target)), { recursive: true });
        await fs.writeFile(path.join(staging, target), bytes);
        notices.push({ source: relative, retained: target, sha256: digest(bytes), bytes: bytes.length });
      }
    }
  }
  async function runtimePackages(directory, relative = "node_modules") {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const rel = relative + "/" + entry.name;
      const candidate = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) throw new NoticeError("Runtime dependency link requires review");
      if (!entry.isDirectory()) throw new NoticeError("Unexpected runtime dependency entry");
      if (entry.name.startsWith("@")) { await runtimePackages(candidate, rel); continue; }
      if (!lock.packages[rel]) throw new NoticeError("Runtime dependency missing from lock");
      const nested = path.join(candidate, "node_modules");
      const stat = await fs.lstat(nested).catch(e => { if (e.code !== "ENOENT") throw e; });
      if (stat) {
        if (!stat.isDirectory() || stat.isSymbolicLink()) throw new NoticeError("Nested runtime dependency link refused");
        await runtimePackages(nested, rel + "/node_modules");
      }
    }
  }
  try {
    const catalog = JSON.parse(await checked(path.join(source, "vendor/runtime-notices/manifest.json")));
    if (catalog.schema_version !== 1 || !Array.isArray(catalog.packages))
      throw new NoticeError("Invalid supplemental manifest");
    const supplemental = new Map();
    for (const entry of catalog.packages) {
      const versions = supplemental.get(entry.name) ?? new Map();
      if (!entry.name || !entry.version || versions.has(entry.version) || !Array.isArray(entry.anchors) ||
          !entry.anchors.length || !Array.isArray(entry.notices) || !Array.isArray(entry.records) ||
          !Array.isArray(entry.unresolved) || entry.unresolved.some(v => typeof v !== "string"))
        throw new NoticeError("Invalid supplemental package");
      versions.set(entry.version, entry);
      supplemental.set(entry.name, versions);
    }
    await runtimePackages(path.join(standalone, "node_modules"));
    for (const [relative, locked] of Object.entries(lock.packages).sort(([a],[b]) => a.localeCompare(b))) {
      if (!relative) continue;
      if (relative.split("/").some(p => !p || p === "." || p === "..") || path.isAbsolute(relative)) throw new NoticeError("Invalid lock path");
      const runtime = await fs.lstat(path.join(standalone, relative)).catch(e => { if (e.code !== "ENOENT") throw e; });
      if (!runtime) continue;
      if (!runtime.isDirectory() || runtime.isSymbolicLink()) throw new NoticeError("Invalid runtime dependency directory");
      const root = path.join(source, relative);
      if (!inside(source, await fs.realpath(root))) throw new NoticeError("Dependency root escapes source");
      const metadata = JSON.parse(await checked(path.join(root, "package.json")));
      if (!metadata.name || metadata.version !== locked.version) throw new NoticeError("Installed dependency differs from lock");
      const runtimeMetadata = await fs.readFile(path.join(standalone, relative, "package.json"), "utf8")
        .catch(e => { if (e.code !== "ENOENT") throw e; });
      if (runtimeMetadata) {
        const actual = JSON.parse(runtimeMetadata);
        if (actual.name !== metadata.name || actual.version !== metadata.version) throw new NoticeError("Runtime dependency differs from installed source");
      }
      const id = digest(relative);
      const notices = [];
      await walk(root, root, id, notices);
      const matches = supplements.supplements.filter(s => s.package === metadata.name);
      if (matches.length > 1) throw new NoticeError("Ambiguous notice supplements");
      if (matches.length) {
        const supplement = matches[0];
        if (supplement.version !== metadata.version || supplement.integrity !== locked.integrity || supplement.resolved !== locked.resolved)
          throw new NoticeError("Notice supplement differs from locked package");
        if (!/^[a-f0-9]{40}$/.test(supplement.source_revision) || !supplement.package_files || !Object.keys(supplement.package_files).length)
          throw new NoticeError("Incomplete notice provenance");
        for (const [file, hash] of Object.entries(supplement.package_files)) {
          const target = path.resolve(root, file);
          if (!inside(root, target) || digest(await checked(target)) !== hash) throw new NoticeError("Notice package bytes differ");
        }
        const legal = path.resolve(source, supplement.license_file);
        if (!inside(path.join(source, "licenses"), legal)) throw new NoticeError("Notice supplement path refused");
        const bytes = await checked(legal);
        if (digest(bytes) !== supplement.license_sha256) throw new NoticeError("Notice supplement bytes differ");
        if ((totalBytes += bytes.length) > 64 * 1024 * 1024) throw new NoticeError("Notice byte budget exceeded");
        const retained = `packages/${id}/UPSTREAM-LICENSE.txt`;
        await fs.mkdir(path.dirname(path.join(staging, retained)), { recursive: true });
        await fs.writeFile(path.join(staging, retained), bytes);
        notices.push({ source: supplement.source_path, retained, sha256: digest(bytes), bytes: bytes.length,
          repository: supplement.source_repository, revision: supplement.source_revision });
      }
      const license = typeof metadata.license === "string" ? metadata.license : "UNDECLARED";
      const unresolved = [], records = [];
      const versions = supplemental.get(metadata.name);
      const extra = versions?.get(locked.version);
      if (versions && !extra) throw new NoticeError("Supplemental lock differs");
      if (metadata.name === "@img/sharp-libvips-linuxmusl-x64" && !extra) {
        throw new NoticeError("Missing supplemental notices for the Alpine libvips runtime");
      }
      if (extra) {
        if (extra.resolved !== locked.resolved ||
            extra.integrity !== locked.integrity) throw new NoticeError("Supplemental lock differs");
        await supplement(root, id, extra, notices, records);
        unresolved.push(...extra.unresolved);
      }
      if (!runtimeMetadata) unresolved.push("runtime-package-metadata-missing");
      if (license === "UNDECLARED") unresolved.push("license-declaration-missing");
      if (!notices.length) unresolved.push("notice-text-missing");
      packages.push({ path: relative, name: metadata.name, version: metadata.version, license,
        resolved: locked.resolved ?? null, integrity: locked.integrity ?? null, notices, records, unresolved });
    }
    if (!packages.length) throw new NoticeError("Empty runtime dependency inventory");
    const inventory = { schema_version: 1, publication_allowed: false,
      scope: "Locked packages retained in Next standalone; nested bundled notice files included. OS/base-image notices excluded.",
      review_required: "Collection is not dependency redistribution clearance; missing texts and license obligations require owner review.",
      packages };
    await fs.writeFile(path.join(staging, "inventory.json"), JSON.stringify(inventory, null, 2) + "\n");
    await fs.rm(output, { recursive: true, force: true });
    await fs.rename(staging, output);
    return inventory;
  } finally { await fs.rm(staging, { recursive: true, force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  collect(process.argv[2] ?? ".", process.argv[3] ?? ".next/standalone").then(result => {
    console.log(JSON.stringify({ packages: result.packages.length,
      unresolved: result.packages.filter(p => p.unresolved.length).length,
      unresolved_packages: result.packages.filter(p => p.unresolved.length).map(p => ({
        path: p.path, name: p.name, version: p.version, reasons: p.unresolved })), publication_allowed: false }));
  }).catch(error => {
    console.error("Dependency notice collection failed:", noticeFailure(error));
    process.exitCode = 1;
  });
}
