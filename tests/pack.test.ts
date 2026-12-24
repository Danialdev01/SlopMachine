import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { afterAll, describe, expect, test } from "vitest";
import { installedPack, installPack } from "../server/pack.ts";

const dir = mkdtempSync("/tmp/slopmachine-pack-");
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Item = { name: string; data?: string | Buffer; mode?: number; size?: number; flags?: number; crc?: number };
/** A small ZIP writer, able to write the lies a hostile ZIP tells. */
function zip(items: Item[]): Buffer {
  const local: Buffer[] = [], central: Buffer[] = [];
  let offset = 0;
  for (const { name, data = "", mode = 0o100644, size, flags = 0, crc } of items) {
    const plain = Buffer.from(data), packed = deflateRawSync(plain), file = Buffer.from(name);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0); common.writeUInt16LE(flags, 2); common.writeUInt16LE(8, 4); common.writeUInt32LE(crc ?? crc32(plain), 10);
    common.writeUInt32LE(packed.length, 14); common.writeUInt32LE(size ?? plain.length, 18); common.writeUInt16LE(file.length, 22);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE((mode << 16) >>> 0, 6); tail.writeUInt32LE(offset, 10);
    local.push(Buffer.from("PK\x03\x04"), common, file, packed);
    central.push(Buffer.from("PK\x01\x02"), Buffer.from([20, 3]), common, tail, file);
    offset += 30 + file.length + packed.length;
  }
  const end = Buffer.alloc(22), list = Buffer.concat(central);
  end.write("PK\x05\x06", "latin1"); end.writeUInt16LE(items.length, 8); end.writeUInt16LE(items.length, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, list, end]);
}
const skills = "sz/plugin/skills/";
const good = (version = "1.3.0"): Item[] => [
  { name: "sz/plugin/.claude-plugin/plugin.json", data: JSON.stringify({ name: "segment-zero-style", version }) },
  ...["sz-visual/engine/main.js", "sz-visual/engine/index.html", "sz-visual/engine/core/a.js", "sz-visual/CATALOG.md", "sz-visual/SKILL.md", "sz-visual/tools/new-episode.mjs",
    "sz-visual/tools/render.mjs", "sz-visual/look_pack/a.jpg", "sz-story/SKILL.md", "sz-sound/SKILL.md"].map((name) => ({ name: skills + name, data: `file ${name}` })),
  { name: skills + "sz-setup/scripts/test-render/package.json", data: "{}" },
];
let n = 0;
const install = (data: Buffer, target: string) => { const file = path.join(dir, `${n++}.zip`); writeFileSync(file, data); return installPack(file, target); };

describe("installing the skill pack", () => {
  test("makes the workspace and replaces an older one", async () => {
    const target = path.join(dir, "good");
    expect(await install(zip(good()), target)).toMatchObject({ version: "1.3.0" });
    expect(readdirSync(target).sort()).toEqual(["engine", "episodes", "look_pack", "pack.json", "package.json", "packs", "qc", "skills", "tools"]);
    expect(readFileSync(path.join(target, "engine/core/a.js"), "utf8")).toBe("file sz-visual/engine/core/a.js");
    expect(existsSync(path.join(target, "skills/sz-visual/engine"))).toBe(false);
    writeFileSync(path.join(target, "engine/old.js"), "");
    const next = await install(zip(good("1.4.0")), target);
    expect(await installedPack(target)).toEqual(next);
    expect(existsSync(path.join(target, "engine/old.js"))).toBe(false);
    expect(readdirSync(dir).filter((name) => /\.(new|old)-/.test(name))).toEqual([]);
  });

  test("adds the caption font that the ZIP lacks, and keeps one that it brings", async () => {
    const target = path.join(dir, "font"), font = path.join(target, "engine/core/Montserrat.ttf");
    await install(zip(good()), target);
    expect(readFileSync(font).equals(readFileSync("server/fonts/Montserrat.ttf"))).toBe(true);
    await install(zip([...good(), { name: `${skills}sz-visual/engine/core/Montserrat.ttf`, data: "their own" }]), target);
    expect(readFileSync(font, "utf8")).toBe("their own");
  });

  test.each<[string, Buffer, RegExp]>([
    ["a file that is no ZIP", Buffer.from("hello, this is a text and not a ZIP file"), /not a ZIP/],
    ["another ZIP", zip([{ name: "readme.txt", data: "x" }]), /not the Segment Zero/],
    ["another plugin", zip([{ name: "sz/plugin/.claude-plugin/plugin.json", data: `{"name":"other","version":"1.0.0"}` }, ...good().slice(1)]), /not the Segment Zero/],
    ["a pack without its engine", zip(good().filter((item) => !item.name.endsWith("main.js"))), /not the Segment Zero/],
    ["a path that leaves the folder", zip([...good(), { name: `${skills}../../../evil.js`, data: "x" }]), /unsafe/],
    ["an absolute path", zip([...good(), { name: "/etc/evil", data: "x" }]), /unsafe/],
    ["a Windows path", zip([...good(), { name: `${skills}..\\evil`, data: "x" }]), /unsafe/],
    ["a link", zip([...good(), { name: `${skills}link`, data: "/etc/passwd", mode: 0o120777 }]), /links/],
    ["the same file twice", zip([...good(), { name: `${skills}SZ-story/skill.md`, data: "x" }]), /twice/],
    ["a password", zip([...good(), { name: `${skills}a`, data: "x", flags: 1 }]), /password/],
    ["a ZIP bomb", zip([...good(), { name: `${skills}a`, data: Buffer.alloc(20_000_000) }]), /too big/],
    ["a bomb that lies about its size", zip([...good(), { name: `${skills}a`, data: Buffer.alloc(20_000_000), size: 100 }]), /damaged/],
    ["a damaged file", zip([...good(), { name: `${skills}a`, data: "x", crc: 1 }]), /damaged/],
    ["too many files", zip([...good(), ...Array.from({ length: 5000 }, (_, i) => ({ name: `f${i}` }))]), /too many/],
  ])("refuses %s and keeps the installed pack", async (_, data, message) => {
    const target = path.join(dir, `keep-${n}`);
    mkdirSync(target);
    writeFileSync(path.join(target, "mine"), "");
    await expect(install(data, target)).rejects.toThrow(message);
    expect(readdirSync(target)).toEqual(["mine"]);
    expect(existsSync(path.join(dir, "evil.js"))).toBe(false);
  });
});
