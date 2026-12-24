import { createHash, randomBytes } from "node:crypto";
import { cp, lstat, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, inflateRawSync } from "node:zlib";

export type PackInfo = { version: string; sha256: string };
/** The upload is at fault, not the server. The message is written for people. */
export class PackError extends Error {}

const MB = 1024 * 1024;
export const PACK_LIMITS = { zip: 100 * MB, files: 5000, file: 50 * MB, total: 300 * MB, ratio: 200 };
const NAME = "segment-zero-style";
const NEEDED = [
  "skills/sz-visual/engine/main.js", "skills/sz-visual/engine/index.html", "skills/sz-visual/engine/core/", "skills/sz-visual/CATALOG.md",
  "skills/sz-visual/SKILL.md", "skills/sz-visual/tools/new-episode.mjs", "skills/sz-visual/tools/render.mjs", "skills/sz-visual/look_pack/",
  "skills/sz-story/SKILL.md", "skills/sz-sound/SKILL.md", "skills/sz-setup/scripts/test-render/package.json",
];

/** Every film loads this caption font, but the ZIP does not hold it: the pack's own setup downloads it. It is free (SIL Open Font License), so it comes with the app. */
const FONT = "engine/core/Montserrat.ttf", OUR_FONT = path.join(path.dirname(fileURLToPath(import.meta.url)), "fonts/Montserrat.ttf");

type Entry = { name: string; method: number; crc: number; packed: number; size: number; offset: number };

/** Reads the list of files in a ZIP and refuses everything a plain archive of files does not need. */
function entries(zip: Buffer): Entry[] {
  const bad = (why: string) => new PackError(`This ZIP cannot be used: ${why}.`);
  let end = zip.length - 22;
  while (end >= 0 && end > zip.length - 65_558 && zip.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0 || zip.readUInt32LE(end) !== 0x06054b50) throw new PackError("This file is not a ZIP.");
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  if (count > PACK_LIMITS.files) throw bad("it holds too many files");
  const found: Entry[] = [], seen = new Set<string>();
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || zip.readUInt32LE(at) !== 0x02014b50) throw bad("its file list is damaged");
    const nameLength = zip.readUInt16LE(at + 28), type = (zip.readUInt32LE(at + 38) >>> 16) & 0o170000;
    const entry = {
      name: zip.toString("utf8", at + 46, at + 46 + nameLength), method: zip.readUInt16LE(at + 10), crc: zip.readUInt32LE(at + 16),
      packed: zip.readUInt32LE(at + 20), size: zip.readUInt32LE(at + 24), offset: zip.readUInt32LE(at + 42),
    };
    if (zip.readUInt16LE(at + 8) & 1) throw bad("it is protected with a password");
    if (type && type !== 0o100000 && type !== 0o040000) throw bad("it holds links or special files");
    const parts = entry.name.replace(/\/$/, "").split("/");
    if (/[\x00-\x1f\\:\ufffd]/.test(entry.name) || parts.some((part) => !part || part === "." || part === "..")) throw bad("it holds unsafe file names");
    const key = parts.join("/").toLowerCase();
    if (seen.has(key)) throw bad("it holds the same file twice");
    seen.add(key);
    if (entry.method !== 0 && entry.method !== 8) throw bad("it is packed in an unknown way");
    total += entry.size;
    if (entry.size > PACK_LIMITS.file || total > PACK_LIMITS.total || entry.size > 1000 + entry.packed * PACK_LIMITS.ratio) throw bad("it is too big when unpacked");
    found.push(entry);
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return found;
}

function content(zip: Buffer, entry: Entry): Buffer {
  const damaged = new PackError(`This ZIP is damaged: ${path.posix.basename(entry.name)} cannot be unpacked.`);
  try {
    if (zip.readUInt32LE(entry.offset) !== 0x04034b50) throw damaged;
    const start = entry.offset + 30 + zip.readUInt16LE(entry.offset + 26) + zip.readUInt16LE(entry.offset + 28);
    const packed = zip.subarray(start, start + entry.packed);
    // The size limit is enforced while unpacking, whatever the file list claims.
    const data = entry.method === 0 ? packed : entry.size ? inflateRawSync(packed, { maxOutputLength: entry.size }) : Buffer.alloc(0);
    if (data.length !== entry.size || crc32(data) !== entry.crc) throw damaged;
    return data;
  } catch { throw damaged; }
}

/**
 * Checks the paid ZIP and unpacks it into `targetDir`: engine/, tools/, look_pack/, skills/, package.json and empty
 * episodes/, packs/ and qc/, the layout the pack's tools expect. The old folder stays until the new one is complete.
 */
export async function installPack(zipPath: string, targetDir: string): Promise<PackInfo> {
  if ((await stat(zipPath)).size > PACK_LIMITS.zip) throw new PackError("This ZIP is too big.");
  const zip = await readFile(zipPath);
  const files = entries(zip);
  const manifest = files.find((file) => /^([^/]+\/)?(plugin\/)?\.claude-plugin\/plugin\.json$/.test(file.name)
    && files.some((other) => other.name === file.name.replace(".claude-plugin/plugin.json", NEEDED[0]!)));
  const root = manifest?.name.replace(".claude-plugin/plugin.json", "");
  if (!manifest || root === undefined || NEEDED.some((name) => !files.some((file) => file.name.startsWith(root + name)))) throw new PackError("This ZIP is not the Segment Zero style pack.");
  let version = "";
  try {
    const plugin = JSON.parse(content(zip, manifest).toString("utf8")) as { name?: unknown; version?: unknown };
    if (plugin.name === NAME && typeof plugin.version === "string" && /^\d+\.\d+\.\d+$/.test(plugin.version)) version = plugin.version;
  } catch { /* told below */ }
  if (!version) throw new PackError("This ZIP is not the Segment Zero style pack.");

  const info = { version, sha256: createHash("sha256").update(zip).digest("hex") };
  const target = path.resolve(targetDir), suffix = randomBytes(6).toString("hex"), fresh = `${target}.new-${suffix}`, old = `${target}.old-${suffix}`;
  try {
    for (const dir of ["episodes", "packs", "qc", "skills"]) await mkdir(path.join(fresh, dir), { recursive: true });
    for (const file of files) {
      if (file.name.endsWith("/") || !file.name.startsWith(root + "skills/")) continue;
      // The engine, tools and pictures live once, at the top of the workspace.
      const inside = file.name.slice(root.length).replace(/^skills\/sz-visual\/(engine|tools|look_pack)\//, "$1/");
      const to = path.join(fresh, ...inside.split("/"));
      await mkdir(path.dirname(to), { recursive: true });
      await writeFile(to, content(zip, file), { flag: "wx" });
    }
    await cp(path.join(fresh, "skills/sz-setup/scripts/test-render/package.json"), path.join(fresh, "package.json"));
    if (!files.some((file) => file.name === `${root}skills/sz-visual/${FONT}`)) await cp(OUR_FONT, path.join(fresh, FONT));
    await writeFile(path.join(fresh, "pack.json"), JSON.stringify(info));
    const replaced = await lstat(target).then(() => true, () => false);
    if (replaced) await rename(target, old);
    try { await rename(fresh, target); } catch (error) { if (replaced) await rename(old, target); throw error; }
  } finally {
    await rm(fresh, { recursive: true, force: true });
    await rm(old, { recursive: true, force: true });
  }
  return info;
}

/** What `installPack` left in this folder, or null. */
export async function installedPack(dir: string): Promise<PackInfo | null> {
  try { return JSON.parse(await readFile(path.join(dir, "pack.json"), "utf8")) as PackInfo; } catch { return null; }
}
