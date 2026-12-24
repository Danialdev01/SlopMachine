// Work folders. File access walks one folder at a time from an open handle and never follows a link,
// so a link that a Codex turn made cannot lead the service out of the folder.
import { createHash, randomBytes } from "node:crypto";
import { constants, createReadStream, existsSync } from "node:fs";
import { copyFile, type FileHandle, lstat, mkdir, open, readdir, rename, rm, stat, symlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installedPack } from "../server/pack.ts";
import { cliEnv, DATA, PACK, run } from "./cli.ts";

export class HttpError extends Error { constructor(readonly status: number, message: string) { super(message); } }

export const FILE_LIMIT = 50 * 1024 * 1024;
const BUNDLE_LIMIT = 300 * 1024 * 1024;
const SHARED = ["engine", "tools", "look_pack", "skills", "package.json"];
const { O_DIRECTORY, O_NOFOLLOW, O_NONBLOCK, O_RDONLY } = constants;

export const projectDir = (project: string) => path.join(DATA, "projects", project);

/** Splits a path inside a work folder, or refuses it. */
export function segments(file: string): string[] {
  const parts = file.split("/");
  if (file.length > 500 || parts.length > 12 || parts.some((part) => !/^[A-Za-z0-9_.@+ -]{1,150}$/.test(part) || /^\.+$/.test(part) || part.startsWith("-"))) throw new HttpError(400, "This file name is not allowed.");
  return parts;
}

const missing = () => new HttpError(404, "This file does not exist.");

async function enter(root: string, dirs: string[], create: boolean): Promise<FileHandle> {
  let dir = await open(root, O_RDONLY | O_DIRECTORY | O_NOFOLLOW).catch(() => { throw missing(); });
  for (const name of dirs) {
    const next = `/proc/self/fd/${dir.fd}/${name}`;
    try {
      if (create) await mkdir(next).catch((error: NodeJS.ErrnoException) => { if (error.code !== "EEXIST") throw error; });
      const inner = await open(next, O_RDONLY | O_DIRECTORY | O_NOFOLLOW);
      await dir.close();
      dir = inner;
    } catch {
      await dir.close();
      throw create ? new HttpError(400, "This folder cannot be used.") : missing();
    }
  }
  return dir;
}

export async function readProjectFile(project: string, file: string): Promise<Buffer> {
  const parts = segments(file), shared = SHARED.includes(parts[0]!);
  const dir = await enter(shared ? PACK : projectDir(project), parts.slice(0, -1), false);
  try {
    const handle = await open(`/proc/self/fd/${dir.fd}/${parts.at(-1)}`, O_RDONLY | O_NOFOLLOW | O_NONBLOCK).catch(() => { throw missing(); });
    try {
      const info = await handle.stat();
      if (!info.isFile()) throw missing();
      if (info.size > FILE_LIMIT) throw new HttpError(413, "This file is too big.");
      return await handle.readFile();
    } finally { await handle.close(); }
  } finally { await dir.close(); }
}

export async function writeProjectFile(project: string, file: string, data: Buffer) {
  const parts = segments(file);
  if (SHARED.includes(parts[0]!)) throw new HttpError(400, "This folder belongs to the skill pack and cannot be changed.");
  if (!existsSync(projectDir(project))) throw new HttpError(404, "This video has no work folder.");
  const dir = await enter(projectDir(project), parts.slice(0, -1), true), base = `/proc/self/fd/${dir.fd}`, temporary = `${base}/.upload-${randomBytes(6).toString("hex")}`;
  try {
    const handle = await open(temporary, "wx", 0o644);
    try { await handle.writeFile(data); } finally { await handle.close(); }
    await rename(temporary, `${base}/${parts.at(-1)}`).catch(() => { throw new HttpError(400, "There is a folder with this name."); });
  } finally {
    await rm(temporary, { force: true });
    await dir.close();
  }
}

const creating = new Map<string, Promise<void>>();
/** Makes a work folder: its own episode, and links to the shared engine, tools, pictures and skills. */
export function createProject(project: string, options: { example?: string; with?: string[] }): Promise<void> {
  const busy = creating.get(project) ?? build(project, options).finally(() => creating.delete(project));
  creating.set(project, busy);
  return busy;
}

async function build(project: string, options: { example?: string; with?: string[] }) {
  const target = projectDir(project);
  if (existsSync(target)) return;
  if (!await installedPack(PACK)) throw new HttpError(409, "The skill pack is not installed.");
  const fresh = path.join(DATA, "projects", `.new-${randomBytes(6).toString("hex")}`);
  try {
    await mkdir(path.join(fresh, "episodes"), { recursive: true });
    for (const name of SHARED) await symlink(path.join(PACK, name), path.join(fresh, name));
    await copyFile(fileURLToPath(new URL("./instructions.md", import.meta.url)), path.join(fresh, "AGENTS.md"));
    const args = [...(options.example ? ["--example", options.example] : []), ...(options.with?.length ? ["--with", options.with.join(",")] : [])];
    const made = await run([process.execPath, "tools/new-episode.mjs", project, ...args], { env: cliEnv(fresh), cwd: fresh, seconds: 60 });
    if (!made.ok) throw new HttpError(422, /no example/i.test(made.text) ? "The pack has no example with this name."
      : /not in engine/i.test(made.text) ? "The pack does not have one of these places or props." : "The work folder could not be made from the pack.");
    await rename(fresh, target);
  } finally { await rm(fresh, { recursive: true, force: true }); }
}

/** Packs the episode folder. The same files always give the same archive. */
export async function bundle(project: string) {
  const episodes = path.join(projectDir(project), "episodes"), episode = path.join(episodes, project);
  if (!await lstat(episode).then((info) => info.isDirectory(), () => false)) throw new HttpError(404, "This video has no work folder.");
  let total = 0;
  for (const entry of await readdir(episode, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    if (!entry.isFile()) throw new HttpError(409, "The episode folder holds a link, which cannot be sent to the renderer.");
    total += (await lstat(path.join(entry.parentPath, entry.name)).catch(() => ({ size: 0 }))).size;
  }
  if (total > BUNDLE_LIMIT) throw new HttpError(413, "The episode folder is too big for the renderer.");
  await mkdir(path.join(DATA, "run"), { recursive: true });
  const file = path.join(DATA, "run", `bundle-${randomBytes(6).toString("hex")}.tar.gz`), remove = () => rm(file, { force: true });
  try {
    const packed = await run(["tar", "--sort=name", "--mtime=@0", "--owner=0", "--group=0", "--numeric-owner", "--mode=u=rwX,go=rX", "-C", episodes, "-czf", file, project], { env: cliEnv(DATA), seconds: 120 });
    if (!packed.ok) throw new HttpError(500, "The episode folder could not be packed.");
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
    return { file, sha256: hash.digest("hex"), size: (await stat(file)).size, remove };
  } catch (error) { await remove(); throw error; }
}
