import { existsSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { db } from "../server/db/index.ts";
import { cost, render, video, videoFile, videoStep } from "../server/db/schema.ts";
import { saveSettings, storeConnection } from "../server/connections.ts";
import { acceptProblems, approve, askChanges, cancelVideo, continueVideo, deleteVideo, pauseVideo, retryStep, videoDir } from "../server/videos.ts";
import { clearDeleted, tick } from "../worker/pipeline/index.ts";
import { Run } from "../worker/pipeline/run.ts";
import { step as renderStep } from "../worker/steps.ts";
import { CODEX_PORT, ELEVENLABS_PORT, MODAL_PORT } from "./env.ts";
import { FakeCodex } from "./fake-codex.ts";
import { FakeElevenLabs } from "./fake-elevenlabs.ts";
import { FakeModal } from "./fake-modal.ts";
import { answering, cleanVideos, connectAll, givePack, goodFilm, goodScript, goodSound, kindOf, look, newVideo, questionOf, ready } from "./video-kit.ts";

vi.mock("../server/queue.ts", () => ({ wake: async () => {}, wakeVideo: async () => {}, wakeSetup: async () => {} }));

const codex = new FakeCodex(), eleven = new FakeElevenLabs(), modal = new FakeModal();
let boss: Awaited<ReturnType<typeof ready>>;
beforeAll(async () => { givePack(codex); await Promise.all([codex.listen(CODEX_PORT), eleven.listen(ELEVENLABS_PORT), modal.listen(MODAL_PORT)]); });
afterAll(() => Promise.all([codex.close(), eleven.close(), modal.close()]));
beforeEach(async () => {
  await cleanVideos();
  codex.reset(); eleven.reset(); modal.reset();
  codex.checks = 0; codex.answer = answering(); modal.speed = 5000;
  boss = await ready(codex);
  await connectAll(codex, boss.id, `http://127.0.0.1:${MODAL_PORT}`);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); });

/** Plays the worker until the video waits for somebody. */
async function drive(id: string, limit = 400) {
  while (limit--) {
    const next = await tick(id);
    if (next === null) return look(id);
    for (const { id: drawn } of await db.select({ id: render.id }).from(render).where(eq(render.videoId, id))) await renderStep(drawn);
  }
  throw new Error("The video never stopped.");
}
const yes = async (id: string) => { expect(await approve(boss, id, await questionOf(id))).toEqual({ ok: true }); return drive(id); };
/** Up to the wanted question. */
async function upTo(stage: "script" | "stills" | "final") {
  const id = await newVideo(boss);
  let now = await drive(id);
  while (now.stage !== stage) { expect(now).toMatchObject({ state: "waiting", problem: null }); now = await yes(id); }
  return id;
}
const failFilm = (name = "camera") => { modal.checks = [{ name: "frame", ok: name !== "frame", text: "FAIL head cut at word 3" }, { name: "camera", ok: name !== "camera", text: "FAIL camera stands still" }, { name: "look", ok: true, text: "fine" }]; };
const bought = () => eleven.paid.map((p) => p.kind);
const costs = () => db.select().from(cost);

test("a topic becomes a finished video with three approvals", async () => {
  const id = await newVideo(boss, "Keep it dry.");
  expect(await drive(id)).toMatchObject({ state: "waiting", stage: "script", step: "script", title: goodScript().title });
  expect(codex.requests[0]).toMatchObject({ search: true, account: "boss", project: id });
  expect(codex.requests[0]!.prompt).toContain("Keep it dry.");
  expect(codex.requests[0]!.prompt).toContain("| `harbour` | Sea and jetty |");
  expect([eleven.charged, await costs()]).toEqual([0, []]);

  expect(await yes(id)).toMatchObject({ state: "waiting", stage: "stills" });
  const film = codex.requests.filter((r) => kindOf(r) === "film");
  expect(film).toHaveLength(2);
  expect(film[0]).toMatchObject({ write: true });
  expect(film[0]!.threadId).toBeUndefined();
  expect(film[1]!.images![0]).toBe("review/scenes-1/sheet.jpg");
  const files = codex.projects.get(id)!;
  expect(JSON.parse(files.get(`episodes/${id}/timeline.json`)!.toString()).film_dur).toBeGreaterThan(40);

  expect(await yes(id)).toMatchObject({ state: "waiting", stage: "final" });
  expect(bought()).toEqual(["speech", "music", ...Array(30).fill("effect")]);
  expect((await costs()).every((c) => c.actualMicros !== null)).toBe(true);
  for (const name of ["final.mp4", "thumbnail.jpg", "vo.mp3"]) expect(existsSync(path.join(videoDir(id), name)), name).toBe(true);
  expect(await yes(id)).toMatchObject({ state: "done", stage: null });
  expect((await db.select().from(videoStep)).every((s) => s.state === "done")).toBe(true);
}, 60_000);

test("notes on the script start a new version in the same conversation", async () => {
  const id = await upTo("script"), asked = await questionOf(id), first = (await look(id)).threadId;
  expect(await askChanges(boss, id, asked, { notes: "Shorter hook." })).toEqual({ ok: true });
  expect(await drive(id)).toMatchObject({ state: "waiting", stage: "script", round: 2 });
  expect(codex.requests[1]).toMatchObject({ threadId: first });
  expect(codex.requests[1]!.prompt).toContain("Shorter hook.");
  await askChanges(boss, id, await questionOf(id), { recheck: true });
  await drive(id);
  expect(codex.requests[2]!.prompt).toContain("Keep the owner's wording exactly");
  expect(eleven.charged).toBe(0);
});

test("notes on the pictures and on the finished video go back to the right step", async () => {
  const id = await upTo("stills");
  await askChanges(boss, id, await questionOf(id), { notes: "Bigger captain." });
  expect(await drive(id)).toMatchObject({ stage: "stills", round: 4 });
  expect(codex.requests.at(-2)!.prompt).toContain("Bigger captain.");
  expect((await db.select().from(videoFile).where(eq(videoFile.kind, "still"))).every((f) => /scenes-[34]-/.test(f.name))).toBe(true);
  await yes(id);

  // Sound only: one new effect is bought and nothing is drawn again.
  const before = eleven.charged, draws = modal.starts.length;
  codex.answer = answering({ sound: () => { const plan = goodSound(); plan.cues[3]!.prompt = "A deeper horn"; return { output: plan }; } });
  await askChanges(boss, id, await questionOf(id), { notes: "Deeper horn.", part: "sound" });
  expect(await drive(id)).toMatchObject({ stage: "final" });
  expect([eleven.charged - before, modal.starts.length - draws]).toEqual([1, 0]);

  // Picture only: the film is drawn again and no sound is bought.
  await askChanges(boss, id, await questionOf(id), { notes: "He should wave.", part: "picture" });
  expect(await drive(id)).toMatchObject({ stage: "final" });
  expect([eleven.charged - before, modal.starts.length - draws]).toEqual([1, 1]);
}, 60_000);

test.each(["before", "after"] as const)("a worker killed %s every save goes on without paying twice", async (when) => {
  const real = Run.prototype.save;
  // Every different save is interrupted once. Ids and times are new on each try, so they do not make a save different.
  const killed = new Set<string>();
  let dead = false, kills = 0;
  vi.spyOn(Run.prototype, "save").mockImplementation(async function (this: Run, tx) {
    if (dead) throw new Error("dead");
    const { lostSince: _, ...rest } = this.data, what = `${this.step.step} ${this.step.round} ${Boolean(tx)} ${JSON.stringify(rest).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, "id")}`;
    if (killed.has(what)) return real.call(this, tx);
    killed.add(what);
    dead = true; kills++;
    if (when === "after") await real.call(this, tx);
    throw new Error("killed");
  });
  const survive = async (id: string) => {
    for (let i = 0; i < 900; i++) {
      dead = false;
      const next = await tick(id).catch(() => 0);
      if (next === null) return look(id);
      for (const { id: drawn } of await db.select({ id: render.id }).from(render)) await renderStep(drawn);
    }
    throw new Error("The video never stopped.");
  };
  const id = await newVideo(boss);
  for (const stage of ["script", "stills", "final"] as const) {
    expect(await survive(id)).toMatchObject({ state: "waiting", stage });
    await approve(boss, id, await questionOf(id));
  }
  expect((await look(id)).state).toBe("done");
  expect(kills).toBeGreaterThan(60);
  expect(eleven.charged).toBe(32);
  expect(codex.requests.map(kindOf)).toEqual(["script", "film", "film", "film", "film", "sound"]);
  expect(new Set(modal.jobStarts).size).toBe(modal.jobStarts.length);
  expect(modal.starts).toHaveLength(1);
  // One voice, two or more picture jobs, one mix, one join, one render.
  expect((await costs()).filter((c) => c.service === "elevenlabs")).toHaveLength(32);
}, 120_000);

test("a lost answer to a paid call asks before paying again", async () => {
  const id = await upTo("script");
  eleven.mode = "hang-up"; eleven.paidOnly = true;
  expect(await yes(id)).toMatchObject({ state: "failed", step: "voice", data: { ask: "paid" }, problem: expect.stringContaining("may already be paid") });
  eleven.mode = "ok";
  expect(await tick(id)).toBeNull();
  expect(eleven.charged).toBe(1);
  const { round } = await look(id);
  const answers = await Promise.all([retryStep(boss, id, round), retryStep(boss, id, round)]);
  expect(answers.filter((a) => "ok" in a)).toHaveLength(1);
  expect(await drive(id)).toMatchObject({ stage: "stills" });
  expect(eleven.charged).toBe(2);
  expect((await costs()).filter((c) => c.service === "elevenlabs").map((c) => c.actualMicros === null).sort()).toEqual([false, true]);
});

test("a refused paid call costs nothing and waits for the admin", async () => {
  const id = await upTo("script");
  eleven.mode = "no-credits"; eleven.paidOnly = true;
  expect(await yes(id)).toMatchObject({ state: "paused", resumeAt: null, problem: expect.stringContaining("credits") });
  expect((await costs()).map((c) => c.actualMicros)).toEqual([0]);
  eleven.mode = "ok";
  await continueVideo(boss, id);
  expect(await drive(id)).toMatchObject({ stage: "stills" });
});

test("a Codex limit pauses and goes on by itself, or uses the OpenAI key", async () => {
  const id = await newVideo(boss), until = new Date(Date.now() + 3 * 3600_000);
  codex.answers.push({ state: "limited", limitedUntil: until.toISOString() });
  expect(await drive(id)).toMatchObject({ state: "paused", resumeAt: until });
  expect(await tick(id)).toBeNull();
  await db.update(video).set({ resumeAt: new Date(Date.now() - 1000) }).where(eq(video.id, id));
  expect(await drive(id)).toMatchObject({ state: "waiting", stage: "script" });

  await storeConnection("openai", { apiKey: "sk-test-openai" }, {}, boss.id);
  await saveSettings({ useOpenaiKey: true });
  const other = await newVideo(boss);
  codex.answers.push({ state: "limited" });
  expect(await drive(other)).toMatchObject({ state: "waiting", stage: "script" });
  expect(codex.requests.slice(-2).map((r) => r.apiKey)).toEqual([undefined, "sk-test-openai"]);
  expect((await costs()).map((c) => c.service)).toEqual(["openai"]);
  expect(JSON.stringify(await db.select().from(videoStep))).not.toContain("sk-test");
});

test("signed out and over the limit both wait for an admin", async () => {
  const id = await newVideo(boss);
  codex.answers.push({ state: "signed_out" });
  expect(await drive(id)).toMatchObject({ state: "paused", resumeAt: null, problem: expect.stringContaining("Sign in") });
  await continueVideo(boss, id);
  await drive(id);
  await saveSettings({ monthlyLimitUsd: 0 });
  expect(await yes(id)).toMatchObject({ state: "paused", step: "voice", problem: expect.stringContaining("spending limit") });
  expect(eleven.charged).toBe(0);
  await saveSettings({ monthlyLimitUsd: 1000 });
  await continueVideo(boss, id);
  expect(await drive(id)).toMatchObject({ stage: "stills" });
});

test("bad Codex answers are corrected twice, then shown", async () => {
  const bad = () => ({ output: { ...goodScript(), world: "moon base", lines: [{ text: "Did you know [whispers] this?" }] } });
  codex.answers.push(bad());
  const id = await newVideo(boss);
  expect((await drive(id)).data.problems).toEqual([]);
  expect(codex.requests[1]!.prompt).toContain("moon base");

  codex.answer = answering({ script: bad });
  const other = await newVideo(boss);
  const stuck = await drive(other);
  expect(stuck).toMatchObject({ state: "waiting", stage: "script" });
  expect(stuck.data.problems!.join(" ")).toContain("moon base");
  expect(codex.requests).toHaveLength(5);

  codex.answer = () => ({ output: "nonsense" });
  const third = await newVideo(boss);
  expect(await drive(third)).toMatchObject({ state: "failed", problem: expect.stringContaining("does not understand") });
  codex.answer = answering();
  await retryStep(boss, third, 1);
  expect(await drive(third)).toMatchObject({ stage: "script" });
});

test("failing checks end after six rounds and can be accepted or tried again", async () => {
  const id = await upTo("stills");
  failFilm();
  expect(await yes(id)).toMatchObject({ state: "failed", step: "animate", round: 6, data: { ask: "checks" } });
  expect((await look(id)).data.problems!.join(" ")).toContain("camera stands still");
  await retryStep(boss, id, 6);
  expect(await drive(id)).toMatchObject({ state: "failed", round: 12 });
  const twice = await Promise.all([acceptProblems(boss, id, 12), acceptProblems(boss, id, 12)]);
  expect(twice.filter((a) => "ok" in a)).toHaveLength(1);
  expect(await drive(id)).toMatchObject({ state: "waiting", stage: "final" });
}, 60_000);

test("scenes show their open problems, and the camera check does not hold them up", async () => {
  failFilm("camera");
  await upTo("stills");
  failFilm("frame");
  const id = await upTo("stills"), now = await look(id);
  expect(now).toMatchObject({ round: 6 });
  expect(now.data.problems!.join(" ")).toContain("head cut");
}, 60_000);

test("a film that cannot be drawn goes back to Codex with the error", async () => {
  const id = await upTo("script");
  modal.failJob = { kind: "stills", error: "film.js: hero is not defined", times: 1 };
  expect(await yes(id)).toMatchObject({ stage: "stills" });
  expect(codex.requests.filter((r) => kindOf(r) === "film")[1]!.prompt).toContain("hero is not defined");
});

test("pictures are approved automatically when that is switched off", async () => {
  await saveSettings({ stillsApproval: false });
  const id = await upTo("script");
  expect(await yes(id)).toMatchObject({ stage: "final" });
}, 60_000);

test("Modal being away is survived, and a long outage pauses without starting anything twice", async () => {
  const id = await upTo("script");
  modal.mode = "down";
  await approve(boss, id, await questionOf(id));
  for (let i = 0; i < 4; i++) expect(await tick(id)).toBeGreaterThan(0);
  expect((await look(id)).activity).toContain("Trying again");
  const { data } = await look(id);
  await db.update(videoStep).set({ data: { ...data, lostSince: new Date(Date.now() - 16 * 60_000).toISOString() } }).where(eq(videoStep.step, "voice"));
  expect(await drive(id)).toMatchObject({ state: "paused" });
  modal.mode = "ok";
  await continueVideo(boss, id);
  expect(await drive(id)).toMatchObject({ stage: "stills" });
  expect(bought()).toEqual(["speech"]);
});

test("cancelling stops the outside job in every step", async () => {
  // Every number of ticks ends somewhere else, so together they pass through each step.
  const seen = new Set<string>();
  codex.checks = 1;
  for (const ticks of [1, 3]) for (const stage of ["script", "stills", "final"] as const) {
    let id: string;
    if (stage === "script") id = await newVideo(boss);
    else { id = await upTo(stage === "stills" ? "script" : "stills"); await approve(boss, id, await questionOf(id)); }
    for (let i = 0; i < ticks * (stage === "final" ? 9 : 2); i++) await tick(id);
    seen.add((await look(id)).step);
    expect(await cancelVideo(boss, id)).toEqual({ ok: true });
    const charged = eleven.charged, started = codex.requests.length;
    expect(await drive(id)).toMatchObject({ state: "cancelled", stage: null });
    expect(await tick(id)).toBeNull();
    expect([eleven.charged, codex.requests.length]).toEqual([charged, started]);
    expect([...codex.jobs.values()].every((job) => job.status.state !== "running")).toBe(true);
    expect(modal.running()).toEqual([]);
  }
  expect(seen.size).toBeGreaterThan(2);
  const waiting = await upTo("script");
  await cancelVideo(boss, waiting);
  expect(await drive(waiting)).toMatchObject({ state: "cancelled" });
}, 60_000);

test("cancelling while the film is drawn stops the render", async () => {
  const id = await upTo("stills");
  modal.speed = 0;
  await approve(boss, id, await questionOf(id));
  for (let i = 0; i < 300 && (await look(id)).step !== "render"; i++) await tick(id);
  for (let i = 0; i < 4; i++) { await tick(id); for (const { id: r } of await db.select({ id: render.id }).from(render)) await renderStep(r); }
  await cancelVideo(boss, id);
  expect(await drive(id)).toMatchObject({ state: "cancelled" });
  expect((await db.select().from(render))[0]).toMatchObject({ state: "cancelled" });
}, 60_000);

test("pausing holds everything, and a running job is picked up again", async () => {
  codex.checks = 3;
  const id = await newVideo(boss);
  await tick(id); await tick(id);
  await pauseVideo(boss, id);
  expect(await tick(id)).toBeNull();
  await continueVideo(boss, id);
  expect(await drive(id)).toMatchObject({ stage: "script" });
  expect(codex.requests).toHaveLength(1);
});

test("a deleted video loses its files and its work folder", async () => {
  const id = await upTo("script");
  expect(await deleteVideo(boss, id)).toEqual({ error: expect.stringContaining("Cancel") });
  await cancelVideo(boss, id);
  await drive(id);
  expect(await deleteVideo(boss, id)).toEqual({ ok: true });
  codex.mode = "down";
  await clearDeleted();
  expect(existsSync(videoDir(id))).toBe(true);
  codex.mode = "ok";
  await clearDeleted();
  expect([existsSync(videoDir(id)), codex.projects.has(id)]).toEqual([false, false]);
});

test("the film answer is used for the thumbnail", async () => {
  codex.answer = answering({ film: () => ({ output: { ...goodFilm(), thumbnailTime: 7.5 } }) });
  await upTo("final");
  expect(modal.inputs("finish")[0]).toMatchObject({ thumbnailTime: 7.5 });
}, 60_000);

test("Codex cannot change the length of the film", async () => {
  const seen: string[] = [];
  codex.answer = answering({ film: () => {
    for (const [id, files] of codex.projects) { seen.push(id); files.set(`episodes/${id}/timeline.json`, Buffer.from('{"film_dur":999}')); }
    return { output: goodFilm() };
  } });
  const id = await upTo("stills");
  expect(seen).toContain(id);
  expect(JSON.parse(codex.projects.get(id)!.get(`episodes/${id}/timeline.json`)!.toString()).film_dur).toBeLessThan(60);
});
