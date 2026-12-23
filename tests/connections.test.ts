import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { crc32 } from "node:zlib";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { action as packAction } from "../app/routes/connections.pack.ts";
import { getConnection, getSettings, reportConnection, saveSettings, secretFor, storeConnection } from "../server/connections.ts";
import { db } from "../server/db/index.ts";
import { cost, video } from "../server/db/schema.ts";
import { queue, SETUP_QUEUE, wakeSetup } from "../server/queue.ts";
import { PACK_LIMIT, PACK_WORKSPACE, receivePack, requestSetup, testElevenLabs } from "../server/setup.ts";
import { spendingBreakdown } from "../server/spending.ts";
import { runSetup, startSetup } from "../worker/setup.ts";
import { CODEX_PORT, ELEVENLABS_PORT, testEnv } from "./env.ts";
import { FakeElevenLabs, GOOD_KEY, OTHER_KEY } from "./fake-elevenlabs.ts";
import { clean, ORIGIN, person, workerOnline } from "./helpers.ts";

vi.mock("../worker/modal-setup.ts", () => ({ deployModal: vi.fn(), probeModal: vi.fn() }));
const { deployModal, probeModal } = vi.mocked(await import("../worker/modal-setup.ts"));

const MODAL = { tokenId: "ak-tokenid12345", tokenSecret: "as-tokensecret12345", proxyId: "wk-proxyid12345", proxySecret: "ws-proxysecret12345" };
const LOGIN = { state: "none", url: null as string | null, code: null as string | null, expiresAt: null as string | null, error: null };

/** Only the parts of the Codex service that these pages use. */
const service = {
  down: false, signedIn: false, login: { ...LOGIN }, calls: [] as string[], packs: 0,
  server: http.createServer(async (q, r) => {
    let size = 0;
    for await (const chunk of q) size += (chunk as Buffer).length;
    const name = `${q.method} ${q.url}`, send = (body: unknown, status = 200) => r.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (q.method !== "GET") service.calls.push(name);
    if (service.down) return send({ error: "Codex is being updated." }, 503);
    if (q.url === "/pack") { service.packs += size; return q.method === "DELETE" ? r.writeHead(204).end() : send({ version: "9.9.9", sha256: "0".repeat(64) }); }
    if (q.url?.endsWith("/login")) {
      if (q.method === "DELETE") { service.login = { ...LOGIN }; return r.writeHead(204).end(); }
      if (q.method === "POST") service.login = { ...LOGIN, state: "waiting", url: "https://auth.openai.com/codex/device", code: "ABCD-12345", expiresAt: new Date(Date.now() + 9e5).toISOString() };
      return send(service.login);
    }
    if (q.method === "DELETE") { service.signedIn = false; return r.writeHead(204).end(); }
    send({ state: service.signedIn ? "signed_in" : "signed_out", limits: service.signedIn ? [{ name: "Five hours", usedPercent: 42, resetsAt: new Date().toISOString() }] : [] });
  }),
};

/** A ZIP with the file names that an installation needs and no paid content. */
function fakePack() {
  const root = "segment-zero-style/", skills = root + "skills/";
  const files: Record<string, string> = {
    [root + ".claude-plugin/plugin.json"]: JSON.stringify({ name: "segment-zero-style", version: "9.9.9" }), [skills + "sz-setup/scripts/test-render/package.json"]: "{}",
  };
  for (const name of ["engine/main.js", "engine/index.html", "engine/core/a.js", "CATALOG.md", "SKILL.md", "tools/new-episode.mjs", "tools/render.mjs", "look_pack/a.txt"]) files[`${skills}sz-visual/${name}`] = "test";
  for (const name of ["sz-story", "sz-sound"]) files[`${skills}${name}/SKILL.md`] = "test";
  const bodies: Buffer[] = [], list: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text), title = Buffer.from(name), head = Buffer.alloc(30), entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt32LE(crc32(data), 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(title.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt32LE(crc32(data), 16); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(title.length, 28); entry.writeUInt32LE(at, 42);
    bodies.push(head, title, data); list.push(entry, title);
    at += 30 + title.length + data.length;
  }
  const end = Buffer.alloc(22), count = Object.keys(files).length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(Buffer.concat(list).length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...bodies, ...list, end]);
}

const fake = new FakeElevenLabs(), logged: string[] = [];
let boss: Awaited<ReturnType<typeof person>>;
beforeAll(async () => {
  await Promise.all([fake.listen(ELEVENLABS_PORT), new Promise<void>((ok) => service.server.listen(CODEX_PORT, "127.0.0.1", ok))]);
  await queue({ worker: true });
});
afterAll(async () => { await (await queue()).stop({ graceful: false }); service.server.closeAllConnections(); service.server.close(); await fake.close(); });
beforeEach(async () => {
  rmSync(testEnv.STORAGE_DIR, { recursive: true, force: true });
  await clean();
  await db.execute(sql`truncate connection, setting, video cascade`);
  await (await queue()).deleteAllJobs(SETUP_QUEUE);
  fake.reset();
  Object.assign(service, { down: false, signedIn: false, login: { ...LOGIN }, calls: [], packs: 0 });
  deployModal.mockReset(); probeModal.mockReset();
  for (const name of ["log", "warn", "error"] as const) vi.spyOn(console, name).mockImplementation((...args) => { logged.push(args.map(String).join(" ")); });
  boss = await person("boss@example.com", "admin");
  await workerOnline();
});
afterEach(() => { vi.restoreAllMocks(); });

const post = async (form: Record<string, string>, to = "/connections") => { const r = await boss.browser.go(to, { form }); return { status: r.status, headers: r.headers, html: await r.text() }; };
const jobs = async () => (await (await queue()).findJobs<{ kind: string }>(SETUP_QUEUE)).filter((j) => j.state === "created").map((j) => j.data.kind).sort();
const until = async (check: () => Promise<boolean>) => { for (let i = 0; i < 80; i++) { if (await check()) return; await new Promise((ok) => setTimeout(ok, 100)); } throw new Error("took too long"); };
const packOk = async () => reportConnection("pack", (await storeConnection("pack", null, { packVersion: "9.9.9" }, boss.id)).version, { state: "ok" });

/* Pages. These need the build. */

test("members and visitors reach none of it, and other websites cannot post", async () => {
  const { browser: member } = await person("ana@example.com", "user");
  for (const at of ["/connections", "/settings", "/connections.data", "/settings.data", "/settings/voice/JBFqnCBsd6RMkjVDRZzb"]) expect((await member.go(at)).status, at).toBe(403);
  for (const [at, intent] of [["/connections", "elevenlabs-connect"], ["/settings", "making"]] as const) expect((await member.go(at, { form: { intent, apiKey: GOOD_KEY } })).status).toBe(403);
  const page = await (await member.go("/account")).text();
  expect(page).not.toContain('href="/connections"');
  for (const origin of ["https://evil.example", null]) {
    for (const at of ["/connections", "/settings"]) expect((await boss.browser.go(at, { form: { intent: "elevenlabs-connect", apiKey: GOOD_KEY }, origin })).status).toBeGreaterThanOrEqual(400);
  }
  expect(await getConnection("elevenlabs")).toBeNull();
  expect(fake.seen).toEqual([]);
});

test("stored keys never appear in a page, its data or the log", async () => {
  await packOk();
  const openai = "sk-openaitestkey1234567890";
  await storeConnection("openai", { apiKey: openai }, { hint: "7890" }, boss.id);
  expect((await post({ intent: "elevenlabs-connect", apiKey: GOOD_KEY })).html).toContain("ElevenLabs works.");
  expect((await post({ intent: "modal-connect", ...MODAL })).html).toContain("Installing the renderer");
  const row = (await getConnection("modal"))!;
  deployModal.mockRejectedValue(new Error(`modal deploy failed for ${MODAL.tokenSecret} and ${MODAL.proxySecret}`));
  await runSetup("modal-deploy");
  expect(await getConnection("modal")).toMatchObject({ state: "problem", problem: "modal deploy failed for … and …", info: { working: "", hint: "2345" } });
  fake.mode = "broken";
  await post({ intent: "elevenlabs-test" });
  const seen = [...logged];
  for (const at of ["/connections", "/connections.data", "/settings", "/settings.data"]) seen.push(await (await boss.browser.go(at)).text());
  for (const secret of [GOOD_KEY, openai, ...Object.values(MODAL), row.secret!, testEnv.ENCRYPTION_KEY, testEnv.CODEX_SERVICE_TOKEN]) expect(seen.some((text) => text.includes(secret))).toBe(false);
  expect(seen.join()).toContain("modal deploy failed for … and …");
});

test("wrong keys are refused, are not repeated and do not replace a working one", async () => {
  await post({ intent: "elevenlabs-connect", apiKey: GOOD_KEY });
  const wrong = "sk_" + "0".repeat(48);
  for (const [apiKey, message] of [["hello there", "does not look like"], [`${GOOD_KEY}\r\nx-evil: 1`, "does not look like"], ["", "does not look like"], [wrong, "does not accept this key"]] as const) {
    const answer = await post({ intent: "elevenlabs-connect", apiKey });
    expect(answer.status).toBe(400);
    expect(answer.html).toContain(message);
    if (apiKey) expect(answer.html).not.toContain(apiKey);
  }
  expect(await secretFor("elevenlabs")).toEqual({ apiKey: GOOD_KEY });
  for (const change of [{ tokenId: "as-swapped12345" }, { proxySecret: "ws-has space" }, { tokenSecret: "" }]) {
    const answer = await post({ intent: "modal-connect", ...MODAL, ...change });
    expect(answer.status).toBe(400);
    expect(answer.html).toContain("must start with");
  }
  expect(await getConnection("modal")).toBeNull();
});

test("the ElevenLabs card shows the plan, warns about the free one, and disconnects", async () => {
  fake.tier = "free";
  const page = (await post({ intent: "elevenlabs-connect", apiKey: GOOD_KEY })).html;
  expect(page).toContain("no commercial licence");
  expect(page).toContain("120,000");
  await post({ intent: "elevenlabs-remove" });
  expect(await getConnection("elevenlabs")).toMatchObject({ state: "off", secret: null, info: {} });
});

test("Codex shows its code only to the admin who asked, never from a cache", async () => {
  const { html, headers } = await post({ intent: "codex-connect" });
  expect(html).toContain("ABCD-12345");
  expect(html).toContain("https://auth.openai.com/codex/device");
  expect(headers.get("cache-control")).toContain("no-store");
  expect(headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  expect(service.calls).toEqual([`POST /accounts/${boss.id}/login`]);
  for (const at of ["/connections", "/connections.data"]) expect((await boss.browser.go(at)).headers.get("cache-control"), at).toContain("no-store");
  Object.assign(service, { signedIn: true, login: { ...LOGIN, state: "done" } });
  const page = await (await boss.browser.go("/connections")).text();
  expect(page).toContain("Five hours");
  expect(page).not.toContain("ABCD-12345");
  await post({ intent: "codex-sign-out" });
  expect(service.calls.at(-1)).toBe(`DELETE /accounts/${boss.id}`);
  service.down = true;
  expect(await (await boss.browser.go("/connections")).text()).toContain("Codex is being updated.");
});

test("the OpenAI key stays unused until it is switched on, and goes off with the key", async () => {
  expect((await post({ intent: "openai-switch", on: "yes" })).status).toBe(400);
  await storeConnection("openai", { apiKey: "sk-openaitestkey1234567890" }, { hint: "7890" }, boss.id);
  expect((await getSettings()).useOpenaiKey).toBe(false);
  expect(await (await boss.browser.go("/connections")).text()).toContain("bills this separately");
  await post({ intent: "openai-switch", on: "yes" });
  expect((await getSettings()).useOpenaiKey).toBe(true);
  await post({ intent: "openai-remove" });
  expect((await getSettings()).useOpenaiKey).toBe(false);
});

test("settings are checked before they are saved", async () => {
  const good = { intent: "making", limit: "25.50", quality: "balanced", model: "gpt-6.3-astra", stills: "on" };
  for (const change of [{ limit: "-1" }, { limit: "1e9" }, { limit: "10001" }, { limit: "" }, { quality: "ultra" }, { quality: "final" }, { model: "gpt 5; rm" }, { model: "" }]) {
    expect((await post({ ...good, ...change }, "/settings")).status, JSON.stringify(change)).toBe(400);
  }
  expect(await getSettings()).toMatchObject({ monthlyLimitUsd: 100, quality: "balanced" });
  const { stills: _, ...withoutStills } = good;
  expect((await post(withoutStills, "/settings")).html).toContain("Settings saved.");
  expect(await getSettings()).toMatchObject({ monthlyLimitUsd: 25.5, stillsApproval: false, quality: "balanced", codexModel: "gpt-6.3-astra" });
});

test("a narrator is chosen by name and heard through our server", async () => {
  expect((await post({ intent: "voice", voice: "6WwXjDDEMyNmFG95zycZ" }, "/settings")).html).toContain("not connected");
  await storeConnection("elevenlabs", { apiKey: GOOD_KEY }, {}, boss.id);
  await post({ intent: "voice", voice: "6WwXjDDEMyNmFG95zycZ" }, "/settings");
  expect(await getSettings()).toMatchObject({ voiceId: "6WwXjDDEMyNmFG95zycZ", voiceName: "Eldrin - Crisp British Baritone" });
  for (const voice of ["madeup12345678901234", "https://evil.example/a", ""]) expect((await post({ intent: "voice", voice }, "/settings")).status).toBe(400);
  expect((await getSettings()).voiceName).toContain("Eldrin");
  const found = await (await boss.browser.go("/settings?voice=american")).text();
  expect(found).toContain("Studio voice");
  expect(found).not.toContain("George");
  expect(found).not.toContain("/preview/");
  const sample = await boss.browser.go("/settings/voice/abcdefghij1234567890");
  expect([sample.status, sample.headers.get("content-type")]).toEqual([200, "audio/mpeg"]);
  for (const id of ["nosample901234567890", "madeup12345678901234", encodeURIComponent("https://evil.example/")]) expect((await boss.browser.go(`/settings/voice/${id}`)).status).toBe(404);
});

/* Behind the pages */

test("a slow test of a replaced key cannot change the new key's state", async () => {
  await storeConnection("elevenlabs", { apiKey: GOOD_KEY }, {}, boss.id);
  fake.keys.delete(GOOD_KEY);
  fake.delay = 400;
  const old = testElevenLabs();
  await until(async () => fake.seen.includes(GOOD_KEY));
  const fresh = await storeConnection("elevenlabs", { apiKey: OTHER_KEY }, { hint: "new" }, boss.id);
  expect(await old).toHaveProperty("error");
  expect(await getConnection("elevenlabs")).toMatchObject({ version: fresh.version, state: "checking", problem: null, info: { hint: "new" } });
  fake.delay = 0;
  await testElevenLabs();
  expect((await getConnection("elevenlabs"))!.state).toBe("ok");
});

const streamOf = (...parts: Uint8Array[]) => new ReadableStream({ start(c) { parts.forEach((p) => c.enqueue(p)); c.close(); } });
const cookie = () => [...boss.browser.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
async function upload(zip: Buffer, headers: Record<string, string> = {}) {
  const request = new Request(`${ORIGIN}/connections/pack`, { method: "PUT", headers: { cookie: cookie(), origin: ORIGIN, "x-own-licence": "yes", "content-length": String(zip.length), ...headers }, body: new Uint8Array(zip) });
  return packAction({ request, params: {}, context: {} } as never).then((r) => ({ status: r.init?.status, ...r.data }), (r: { init?: { status: number }; status?: number }) => ({ status: r.init?.status ?? r.status }));
}

test("the skill pack is installed for the worker and for Codex, then the renderer follows", async () => {
  await storeConnection("modal", MODAL, {}, boss.id);
  const zip = fakePack();
  expect(await upload(zip)).toEqual({ status: 200, done: "Skill pack 9.9.9 is installed." });
  expect(await getConnection("pack")).toMatchObject({ state: "ok", secret: null, info: { packVersion: "9.9.9" } });
  expect(existsSync(path.join(PACK_WORKSPACE, "engine/main.js"))).toBe(true);
  expect(service.packs).toBe(zip.length);
  expect(await jobs()).toEqual(["modal-deploy"]);
  // Nothing hands the file out again.
  for (const at of ["/connections/pack", "/connections/pack.data", "/pack/upload.zip"]) expect((await boss.browser.go(at)).status, at).toBeGreaterThanOrEqual(400);
  await post({ intent: "pack-remove" });
  expect(existsSync(path.join(testEnv.STORAGE_DIR, "pack"))).toBe(false);
  expect((await getConnection("pack"))!.state).toBe("off");
});

test("when Codex is down the ZIP is kept, and installing again finishes the work", async () => {
  service.down = true;
  expect(await upload(fakePack())).toMatchObject({ status: 400, error: expect.stringContaining("Codex is being updated.") });
  expect((await getConnection("pack"))!.state).toBe("problem");
  service.down = false;
  expect((await post({ intent: "pack-again" })).html).toContain("Skill pack 9.9.9 is installed.");
  expect((await getConnection("pack"))!.state).toBe("ok");
});

test("bad uploads are refused and leave nothing behind", async () => {
  await upload(fakePack());
  expect(await upload(fakePack(), { "x-own-licence": "no" })).toMatchObject({ status: 400, error: expect.stringContaining("licence") });
  expect(await upload(fakePack(), { origin: "https://evil.example" })).toEqual({ status: 403 });
  expect(await upload(fakePack(), { cookie: "" })).toEqual({ status: 302 });
  expect(await upload(Buffer.from("hello, not a zip"))).toMatchObject({ error: "This is not a ZIP file." });
  expect(await upload(Buffer.from("PK\x03\x04 damaged"))).toMatchObject({ status: 400 });
  const zip = fakePack();
  expect(await receivePack(streamOf(zip.subarray(0, 50)), zip.length, boss.id)).toEqual({ error: "The upload stopped early. Try again." });
  expect(await receivePack(streamOf(), PACK_LIMIT + 1, boss.id)).toEqual({ error: "The file is larger than 300 MB." });
  // A sender that hides the size is stopped while it sends.
  const chunk = new Uint8Array(8 * 1024 * 1024).fill(80), first = chunk.slice();
  first.set([80, 75]);
  let sent = 0;
  const endless = new ReadableStream({ pull(c) { c.enqueue(sent++ ? chunk : first); } });
  expect(await receivePack(endless, 0, boss.id)).toEqual({ error: "The file is larger than 300 MB." });
  expect(sent).toBeLessThan(50);
  const slow = receivePack(new ReadableStream({ async pull(c) { await new Promise((ok) => setTimeout(ok, 300)); c.error(new Error("gone")); } }), 0, boss.id);
  expect(await receivePack(streamOf(zip), 0, boss.id)).toEqual({ error: "Another upload is still running." });
  expect(await slow).toHaveProperty("error");
  expect(readdirSync(path.join(testEnv.STORAGE_DIR, "pack")).sort()).toEqual(["upload.zip", "workspace"]);
  expect(readFileSync(path.join(testEnv.STORAGE_DIR, "pack/upload.zip")).equals(zip)).toBe(true);
  expect(await getConnection("pack")).toMatchObject({ state: "ok" });
});

test("Modal tokens wait for the skill pack", async () => {
  await post({ intent: "modal-connect", ...MODAL });
  expect((await getConnection("modal"))!.problem).toContain("Upload the skill pack");
  expect(await requestSetup("modal-deploy")).toHaveProperty("error");
  expect(await requestSetup("modal-probe")).toHaveProperty("error");
  expect(await jobs()).toEqual([]);
});

test("one setup job runs at a time, twice asked is once done, and new tokens keep their own state", async () => {
  await packOk();
  const old = await storeConnection("modal", MODAL, {}, boss.id);
  await requestSetup("modal-deploy"); await requestSetup("modal-deploy");
  expect(await jobs()).toEqual(["modal-deploy"]);
  let running = 0, most = 0;
  const work = async (version: number) => {
    most = Math.max(most, ++running);
    await new Promise((ok) => setTimeout(ok, 400));
    running--;
    await reportConnection("modal", version, { state: "ok", info: { build: `build-${version}` } });
  };
  deployModal.mockImplementation(work); probeModal.mockImplementation(work);
  const line = await queue();
  await startSetup(line);
  await until(async () => deployModal.mock.calls.length === 1);
  expect((await getConnection("modal"))!.info.working).toBe("Installing the renderer");
  const fresh = await storeConnection("modal", { ...MODAL, tokenId: "ak-another12345" }, {}, boss.id);
  await requestSetup("modal-deploy"); await wakeSetup("modal-probe");
  await until(async () => deployModal.mock.calls.length === 2 && probeModal.mock.calls.length === 1 && running === 0 && !(await getConnection("modal"))!.info.working);
  expect(deployModal.mock.calls.map(([v]) => v)).toEqual([old.version, fresh.version]);
  expect(most).toBe(1);
  expect(await getConnection("modal")).toMatchObject({ state: "ok", info: { build: `build-${fresh.version}`, working: "" } });
  await line.offWork(SETUP_QUEUE);
});

test("after a restart an installation goes on, a paid test does not, and nothing stays 'working'", async () => {
  await packOk();
  const line = await queue(), { version } = await storeConnection("modal", MODAL, { working: "Installing the renderer" }, boss.id);
  const restart = async () => { await startSetup(line); };
  // The job was running when the worker stopped.
  await wakeSetup("modal-deploy");
  await line.fetch(SETUP_QUEUE);
  deployModal.mockImplementation(async (v) => { await reportConnection("modal", v, { state: "ok", info: { build: "b1" } }); });
  await restart();
  await until(async () => (await getConnection("modal"))!.state === "ok" && !(await getConnection("modal"))!.info.working);
  await line.offWork(SETUP_QUEUE);

  await reportConnection("modal", version, { state: "ok", info: { working: "Testing graphics cards" } });
  await wakeSetup("modal-probe");
  await line.fetch(SETUP_QUEUE);
  await restart();
  expect(await getConnection("modal")).toMatchObject({ state: "ok", info: { working: "", gpuResult: "The test was interrupted. Start it again." } });
  await line.offWork(SETUP_QUEUE);
  expect(probeModal).not.toHaveBeenCalled();

  // Marked as working, but the job is gone.
  await storeConnection("modal", MODAL, { working: "Waiting for the background worker" }, boss.id);
  await restart();
  await line.offWork(SETUP_QUEUE);
  expect(await getConnection("modal")).toMatchObject({ state: "problem", problem: "The installation was interrupted. Start it again.", info: { working: "" } });
});

test("spending is split by service and by video", async () => {
  await saveSettings({ monthlyLimitUsd: 10 });
  const [made] = await db.insert(video).values({ topic: "The elephant trial", title: "Mary" }).returning();
  await db.insert(cost).values([
    { key: "a", service: "modal", reservedMicros: 900_000, actualMicros: 500_000, videoId: made!.id }, { key: "b", service: "elevenlabs", reservedMicros: 200_000, videoId: made!.id },
    { key: "c", service: "modal", reservedMicros: 100_000 }, { key: "old", service: "openai", reservedMicros: 5_000_000, createdAt: new Date(Date.now() - 40 * 864e5) },
  ]);
  expect(await spendingBreakdown()).toEqual({
    services: [{ service: "modal", micros: 600_000, open: 100_000 }, { service: "elevenlabs", micros: 200_000, open: 200_000 }],
    videos: [{ id: made!.id, title: "Mary", micros: 700_000 }, { id: null, title: null, micros: 100_000 }],
  });
  const page = await (await boss.browser.go("/settings")).text();
  expect(page).toContain("Mary");
  expect(page).toContain("$0.80");
});
