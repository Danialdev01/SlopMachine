import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { removeConnection, reportConnection, saveSettings } from "../server/connections.ts";
import { db } from "../server/db/index.ts";
import { approval, video, videoStep } from "../server/db/schema.ts";
import type { Script } from "../server/types.ts";
import { approve, askChanges, cancelVideo, continueVideo, createVideo, deleteVideo, missing, pauseVideo, retryStep, saveScript } from "../server/videos.ts";
import { checkScript, checkSound, host } from "../worker/pipeline/answers.ts";
import { stillTimes } from "../worker/pipeline/steps.ts";
import { pack } from "../worker/pipeline/tar.ts";
import { CODEX_PORT } from "./env.ts";
import { FakeCodex } from "./fake-codex.ts";
import { cleanVideos, goodScript, goodSound, look, newVideo, questionOf, ready } from "./video-kit.ts";

vi.mock("../server/queue.ts", () => ({ wake: async () => {}, wakeVideo: async () => {}, wakeSetup: async () => {} }));

const codex = new FakeCodex();
let boss: Awaited<ReturnType<typeof ready>>, count = 0;
beforeAll(() => codex.listen(CODEX_PORT));
afterAll(() => codex.close());
beforeEach(async () => { await cleanVideos(); codex.reset(); boss = await ready(codex, `boss${count++}`); });

const script = (change: Partial<Script> = {}): Script => { const made = goodScript(); return { ...made, lines: made.lines.map(({ text }, i) => ({ id: `l${i + 1}`, text })), ...change }; };
/** A video that waits with a script, without any worker. */
async function waiting() {
  const id = await newVideo(boss);
  await db.update(video).set({ state: "waiting", stage: "script", script: script() });
  return id;
}
const texts = () => script().lines.map((line) => line.text);
const won = (answers: object[]) => answers.filter((answer) => "ok" in answer).length;

test("a video needs every connection, a voice and the worker", async () => {
  const start = () => createVideo(boss, { id: crypto.randomUUID(), topic: "A long enough topic" });
  await removeConnection("modal");
  expect(await start()).toEqual({ error: expect.stringContaining("Connect Modal") });
  await reportConnection("elevenlabs", 1, { state: "problem", problem: "The key was refused." });
  await saveSettings({ voiceId: null });
  await db.execute(sql`update worker_status set seen_at = now() - interval '5 minutes'`);
  expect((await missing(boss)).map((m) => m.id)).toEqual(["modal", "elevenlabs", "voice", "worker"]);
  expect((await missing({ ...boss, id: "somebody" })).map((m) => m.id)).toContain("codex");
  expect(await db.select().from(video)).toHaveLength(0);
});

test("the same form sent twice makes one video", async () => {
  const form = { id: crypto.randomUUID(), topic: "The keeper and the lamp" };
  expect(await Promise.all([createVideo(boss, form), createVideo(boss, form), createVideo(boss, form)])).toEqual(Array(3).fill({ id: form.id }));
  expect([await db.select().from(video), await db.select().from(videoStep)].map((rows) => rows.length)).toEqual([1, 1]);
  expect(await createVideo(boss, { id: "x", topic: "A long enough topic" })).toHaveProperty("error");
  expect(await createVideo(boss, { id: crypto.randomUUID(), topic: " a " })).toHaveProperty("error");
});

test("members can change nothing", async () => {
  const id = await waiting(), member = { ...boss, isAdmin: false }, asked = await questionOf(id);
  const all = [createVideo(member, { id: crypto.randomUUID(), topic: "A long topic" }), approve(member, id, asked), saveScript(member, id, asked, texts()), askChanges(member, id, asked, { notes: "x" }),
    pauseVideo(member, id), continueVideo(member, id), cancelVideo(member, id), retryStep(member, id, 1), deleteVideo(member, id)];
  for (const answer of await Promise.all(all)) expect(answer).toHaveProperty("error");
  expect(await look(id)).toMatchObject({ state: "waiting", round: 1, cancelRequested: false });
});

test("double clicks and two tabs decide once", async () => {
  const id = await waiting(), asked = await questionOf(id);
  const answers = await Promise.all([approve(boss, id, asked), approve(boss, id, asked), askChanges(boss, id, asked, { notes: "No." })]);
  expect(won(answers)).toBe(1);
  expect(await db.select().from(approval)).toHaveLength(1);
  expect(await db.select().from(videoStep)).toHaveLength(2);
});

test("an answer belongs to the text that was on the screen", async () => {
  const id = await waiting(), old = await questionOf(id), lines = texts();
  lines[3] = "The other tab wrote this line about the brass lamp.";
  expect(await saveScript(boss, id, old, lines)).toEqual({ ok: true });
  expect(await approve(boss, id, old)).toEqual({ error: expect.stringContaining("another tab") });
  lines[4] = "";
  expect(await approve(boss, id, await questionOf(id), lines)).toEqual({ ok: true });
  const now = await look(id);
  expect(now).toMatchObject({ step: "voice", state: "working", threadId: null });
  expect(now.script!.lines.map((line) => line.id)).toEqual(lines.filter(Boolean).map((_, i) => `l${i + 1}`));
  expect(now.script!.lines[3]!.text).toContain("other tab");
});

test("edits that cannot be spoken are refused", async () => {
  const id = await waiting(), asked = await questionOf(id);
  for (const lines of [[], ["Too short."], texts().map((line, i) => (i ? line : `[whispers] ${line}`)), texts().map((line) => `${line} ${line} ${line}`)]) expect(await saveScript(boss, id, asked, lines)).toHaveProperty("error");
  expect(await askChanges(boss, id, asked, { notes: "  " })).toHaveProperty("error");
  expect((await look(id)).script).toEqual(script());
});

test("pause, continue and cancel only work when they make sense", async () => {
  const id = await newVideo(boss);
  expect(await continueVideo(boss, id)).toHaveProperty("error");
  expect(won(await Promise.all([pauseVideo(boss, id), pauseVideo(boss, id)]))).toBe(1);
  expect(await continueVideo(boss, id)).toEqual({ ok: true });
  expect(await retryStep(boss, id, 1)).toHaveProperty("error");
  expect(await cancelVideo(boss, id)).toEqual({ ok: true });
  expect(await pauseVideo(boss, id)).toHaveProperty("error");
  expect(await deleteVideo(boss, id)).toHaveProperty("error");
});

test("the script check finds what matters", () => {
  const known = { worlds: new Set(["harbour"]), cast: new Set(["captain", "granny"]) }, check = (change: Partial<Script>) => checkScript(script(change), known).join(" ");
  expect(checkScript(script(), known)).toEqual([]);
  const first = (text: string) => ({ lines: script().lines.map((line, i) => (i ? line : { ...line, text })) }), last = (text: string) => ({ lines: script().lines.map((line, i, all) => (i < all.length - 1 ? line : { ...line, text })) });
  expect(check(first("Did you know that keepers sleep?"))).toContain("weak hook");
  expect(check(last("Follow me for more stories."))).toContain("payoff");
  expect(check(first("A keeper [laughs] left in 1901."))).toMatch(/plain spoken text.*digits/);
  expect(check({ lines: script().lines.slice(0, 7) })).toContain("words");
  expect(check({ world: "moon" })).toContain("catalog of places");
  expect(check({ cast: ["wizard"] })).toContain("wizard");
  const source = (url: string) => ({ facts: script().facts.map((fact) => ({ ...fact, sources: [fact.sources[0]!, { title: "x", url }] })) });
  expect(check(source("http://paper.example.net/1"))).toContain("https");
  expect(check(source("https://en.example.org/other"))).toContain("different websites");
  expect([host("https://news.bbc.co.uk/a"), host("https://www.bbc.co.uk/b"), host("https://127.0.0.1/"), host("javascript:alert(1)")]).toEqual(["bbc.co.uk", "bbc.co.uk", null, null]);
});

test("the sound check finds what the mixer would refuse", () => {
  const plan = (change: (made: ReturnType<typeof goodSound>) => void) => { const made = goodSound(); change(made); return checkSound({ ...made, cues: made.cues.map(({ seconds, ...cue }) => ({ ...cue, kind: cue.kind as "hit", ...(seconds ? { seconds } : {}) })) }, 180, 50).join(" "); };
  expect(plan(() => {})).toBe("");
  expect(plan((p) => { p.cues[2]!.file = "../x.mp3"; })).toContain("door-slam.mp3");
  expect(plan((p) => { p.cues[2]!.word = 180; })).toContain("0 to 179");
  expect(plan((p) => { p.cues[2]!.file = p.cues[3]!.file; })).toContain("own file");
  expect(plan((p) => { p.cues.length = 5; })).toContain("5 sounds");
});

test("pictures cover the whole film and stay inside it", () => {
  const times = stillTimes({ stills: [-3, 12.345, 999, NaN, ...Array.from({ length: 40 }, (_, i) => i * 1.1)] }, 50, "animate");
  expect(times.length).toBeLessThanOrEqual(24);
  expect([times[0], times.at(-1)! < 50, times.at(-1)! > 49.9, times.includes(12.35)]).toEqual([0, true, true, true]);
  expect(Math.max(...times.slice(1).map((t, i) => t - times[i]!))).toBeLessThan(5);
});

test("bundles are ordinary archives and always the same", () => {
  const files = { "sound.json": "{}", "sfx/a.mp3": Buffer.alloc(1300, 7) }, made = pack("sound", files), dir = mkdtempSync("/tmp/slopmachine-tar-");
  try {
    expect(pack("sound", { "sfx/a.mp3": files["sfx/a.mp3"], "sound.json": "{}" }).sha256).toBe(made.sha256);
    writeFileSync(path.join(dir, "x.tar.gz"), made.data);
    expect(execFileSync("tar", ["-tzf", path.join(dir, "x.tar.gz")], { encoding: "utf8" }).trim().split("\n")).toEqual(["sound/sfx/a.mp3", "sound/sound.json"]);
    expect(execFileSync("tar", ["-xzOf", path.join(dir, "x.tar.gz"), "sound/sfx/a.mp3"]).equals(files["sfx/a.mp3"])).toBe(true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
