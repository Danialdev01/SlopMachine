import { createWriteStream } from "node:fs";
import { access, mkdir, readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { sql } from "drizzle-orm";
import { codex, CodexError } from "./codex.ts";
import { getConnection, removeConnection, reportConnection, saveSettings, storeConnection, type Secrets } from "./connections.ts";
import { db } from "./db/index.ts";
import { connection, type Connection } from "./db/schema.ts";
import { elevenlabs, ElevenLabsError } from "./elevenlabs.ts";
import { env } from "./env.ts";
import { installPack, PackError } from "./pack.ts";
import { wakeSetup, type SetupKind } from "./queue.ts";
import { open } from "./secrets.ts";
import type { ConnectionInfo, ServiceId } from "./types.ts";

export type Answer = { done: string } | { error: string };
const NO_KEY = { error: "ENCRYPTION_KEY is not set on the server, so keys cannot be stored." };
const text = (error: unknown, otherwise: string) => (error instanceof ElevenLabsError || error instanceof CodexError ? error.message : otherwise);

/** What a page may know about a connection. The sealed key never leaves the server. */
export function view(row: Connection | null) {
  const { working, url: _, ...info } = row?.info ?? {};
  return {
    connected: Boolean(row && row.state !== "off" && (row.secret || row.id === "pack")), state: row?.state ?? "off", problem: row?.problem ?? null, info,
    working: working || null, installed: Boolean(row?.info.build), version: row?.version ?? 0, checkedAt: row?.checkedAt ?? null,
  };
}

/* Keys */

const hint = (key: string) => key.slice(-4);
const clean = (value: FormDataEntryValue | null) => (typeof value === "string" ? value.trim() : "");

export async function connectElevenLabs(form: FormData, by: string): Promise<Answer> {
  if (!env.ENCRYPTION_KEY) return NO_KEY;
  const apiKey = clean(form.get("apiKey"));
  if (!/^(sk_)?[A-Za-z0-9]{32,128}$/.test(apiKey)) return { error: "This does not look like an ElevenLabs key. A key starts with sk_ and has no spaces." };
  // Tested before it is stored, so a wrong key never replaces one that works.
  try { await elevenlabs.account(apiKey); }
  catch (error) { if (error instanceof ElevenLabsError && error.refused) return { error: error.message }; }
  await storeConnection("elevenlabs", { apiKey }, { hint: hint(apiKey) }, by);
  return testElevenLabs();
}

export async function testElevenLabs(): Promise<Answer> {
  // The key and its version come from the same row, so a result can only count for the key that was tested.
  const row = await getConnection("elevenlabs");
  if (!row?.secret) return { error: "ElevenLabs is not connected." };
  try {
    const { apiKey } = open<Secrets["elevenlabs"]>("elevenlabs", row.secret);
    await reportConnection("elevenlabs", row.version, { state: "ok", info: await elevenlabs.account(apiKey) });
    return { done: "ElevenLabs works." };
  } catch (error) {
    const problem = error instanceof Error && !(error instanceof ElevenLabsError) ? readable(error) : text(error, "The test did not work.");
    await reportConnection("elevenlabs", row.version, { state: "problem", problem });
    return { error: problem };
  }
}

const readable = (error: Error) => (error.message.startsWith("A stored key cannot be read") || error.message.startsWith("ENCRYPTION_KEY") ? error.message : "The test did not work.");

const OPENAI_URL = process.env.OPENAI_URL ?? "https://api.openai.com";

export async function connectOpenai(form: FormData, by: string): Promise<Answer> {
  if (!env.ENCRYPTION_KEY) return NO_KEY;
  const apiKey = clean(form.get("apiKey"));
  if (!/^sk-[A-Za-z0-9_-]{20,300}$/.test(apiKey)) return { error: "This does not look like an OpenAI key. A key starts with sk- and has no spaces." };
  const response = await fetch(`${OPENAI_URL}/v1/models`, { headers: { authorization: `Bearer ${apiKey}` }, redirect: "error", signal: AbortSignal.timeout(15_000) }).catch(() => null);
  void response?.body?.cancel().catch(() => {});
  if (response?.status === 401) return { error: "OpenAI does not accept this key." };
  const row = await storeConnection("openai", { apiKey }, { hint: hint(apiKey) }, by);
  // A key limited to some permissions may answer 403 here and still work for Codex.
  const reached = response && (response.ok || response.status === 403);
  await reportConnection("openai", row.version, reached ? { state: "ok" } : { state: "problem", problem: "OpenAI could not be reached, so the key is not tested yet. Add it again to test it." });
  return { done: "The OpenAI key is stored. It is used only while the switch is on." };
}

const MODAL_FIELDS = [["tokenId", "ak-", "Token ID"], ["tokenSecret", "as-", "Token secret"], ["proxyId", "wk-", "Proxy token ID"], ["proxySecret", "ws-", "Proxy token secret"]] as const;

export async function connectModal(form: FormData, by: string): Promise<Answer> {
  if (!env.ENCRYPTION_KEY) return NO_KEY;
  const secret = {} as Secrets["modal"];
  for (const [name, prefix, label] of MODAL_FIELDS) {
    const value = clean(form.get(name));
    if (!value.startsWith(prefix) || !/^[a-z]{2}-[A-Za-z0-9_-]{6,200}$/.test(value)) return { error: `${label} must start with ${prefix} and have no spaces.` };
    secret[name] = value;
  }
  const row = await storeConnection("modal", secret, { hint: hint(secret.tokenId) }, by);
  if (!(await packReady())) {
    await reportConnection("modal", row.version, { state: "problem", problem: "The tokens are stored. Upload the skill pack, and the renderer is installed right after it." });
    return { done: "The tokens are stored." };
  }
  return requestSetup("modal-deploy");
}

export async function disconnect(id: Exclude<ServiceId, "pack">): Promise<Answer> {
  await removeConnection(id);
  if (id === "openai") await saveSettings({ useOpenaiKey: false });
  return { done: `${{ modal: "Modal", elevenlabs: "ElevenLabs", openai: "The OpenAI key" }[id]} is removed from this app.` };
}

/* Work for the background worker */

/** Changes only what is said about Modal, so a result that arrives at the same time is never overwritten. */
export const noteModal = (version: number, info: ConnectionInfo) => db.update(connection).set({ info: sql`${connection.info} || ${JSON.stringify(info)}::jsonb` })
  .where(sql`${connection.id} = 'modal' and ${connection.version} = ${version}`);

export const packReady = async () => (await getConnection("pack"))?.state === "ok";

export async function requestSetup(kind: SetupKind): Promise<Answer> {
  const row = await getConnection("modal");
  if (!row?.secret) return { error: "Connect Modal first." };
  if (kind === "modal-deploy" && !(await packReady())) return { error: "Upload the skill pack first. The renderer needs it." };
  if (kind === "modal-probe" && !row.info.build) return { error: "Install the renderer first." };
  if (!row.info.working) await noteModal(row.version, { working: "Waiting for the background worker" });
  try { await wakeSetup(kind); }
  catch {
    await noteModal(row.version, { working: "" });
    return { error: "The background worker has not started yet. Try again in a minute." };
  }
  return { done: kind === "modal-deploy" ? "Installing the renderer. This page shows the progress." : "The graphics test has started." };
}

/* Skill pack */

export const PACK_LIMIT = 300 * 1024 * 1024;
const PACK_DIR = path.join(env.STORAGE_DIR, "pack"), PACK_ZIP = path.join(PACK_DIR, "upload.zip");
/** Installing replaces this whole folder, so the ZIP must not be inside it. */
export const PACK_WORKSPACE = path.join(PACK_DIR, "workspace");
let busy = false;
class Rejected extends Error {}

/** Writes the upload straight to disk, checks and installs it here for the worker, then gives it to the Codex service. */
export async function receivePack(body: ReadableStream | null, length: number, by: string): Promise<Answer> {
  if (length > PACK_LIMIT) return { error: "The file is larger than 300 MB." };
  if (!body) return { error: "Choose the ZIP file first." };
  if (busy) return { error: "Another upload is still running." };
  busy = true;
  const partial = path.join(PACK_DIR, "upload.zip.part");
  try {
    await mkdir(PACK_DIR, { recursive: true, mode: 0o700 });
    let size = 0;
    const check = new Transform({
      transform(chunk: Buffer, _, next) {
        const first = size === 0;
        size += chunk.length;
        if (size > PACK_LIMIT) next(new Rejected("The file is larger than 300 MB."));
        else if (first && chunk.length >= 2 && chunk.toString("latin1", 0, 2) !== "PK") next(new Rejected("This is not a ZIP file."));
        else next(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(body as import("node:stream/web").ReadableStream), check, createWriteStream(partial, { mode: 0o600 }));
    if (length && size !== length) throw new Rejected("The upload stopped early. Try again.");
    if (!size) throw new Rejected("The file is empty.");
    return await install(partial, by);
  } catch (error) {
    return { error: error instanceof Rejected ? error.message : "The upload stopped early or could not be saved. Try again." };
  } finally {
    await rm(partial, { force: true }).catch(() => {});
    busy = false;
  }
}

/** Repeats the installation with the file that is already here, for example after the Codex service was down. */
export async function reinstallPack(by: string): Promise<Answer> {
  if (busy) return { error: "Another upload is still running." };
  if (!(await access(PACK_ZIP).then(() => true, () => false))) return { error: "The file is no longer here. Upload it again." };
  busy = true;
  try { return await install(PACK_ZIP, by); } finally { busy = false; }
}

async function install(zip: string, by: string): Promise<Answer> {
  let pack: { version: string; sha256: string };
  try { pack = await installPack(zip, PACK_WORKSPACE); }
  catch (error) {
    if (!(error instanceof PackError)) console.error("skill pack:", error instanceof Error ? error.message.slice(0, 300) : "unknown error");
    return { error: error instanceof PackError ? error.message : "The skill pack could not be installed. Check the free disk space and try again." };
  }
  if (zip !== PACK_ZIP) await rename(zip, PACK_ZIP);
  const row = await storeConnection("pack", null, { packVersion: pack.version, sha256: pack.sha256 }, by);
  try { await codex.installPack(await readFile(PACK_ZIP)); }
  catch (error) {
    const problem = `The file is here, but Codex did not get it. ${text(error, "")}`.trim();
    await reportConnection("pack", row.version, { state: "problem", problem });
    return { error: problem };
  }
  await reportConnection("pack", row.version, { state: "ok" });
  // The renderer on Modal holds a copy of the engine, so a new pack means a new installation.
  if ((await getConnection("modal"))?.secret) await requestSetup("modal-deploy");
  return { done: `Skill pack ${pack.version} is installed.` };
}

export async function removePack(): Promise<Answer> {
  if (busy) return { error: "Another upload is still running." };
  try { await codex.removePack(); }
  catch (error) { return { error: `Codex could not remove its copy, so nothing was removed. ${text(error, "")}`.trim() }; }
  await rm(PACK_DIR, { recursive: true, force: true });
  await removeConnection("pack");
  return { done: "The skill pack is removed from this server." };
}
