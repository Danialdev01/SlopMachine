import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { db } from "../server/db/index.ts";
import { cost, render, renderPart, video } from "../server/db/schema.ts";
import { getConnection, reportConnection, saveSettings, storeConnection } from "../server/connections.ts";
import { drawLimit, jobReserve, modal, ModalError, renderReserve } from "../server/modal.ts";
import { createEpisodeRender, createRender, partsFor, price, requestCancel, videoPath } from "../server/renders.ts";
import { step } from "../worker/steps.ts";
import { MODAL_PORT, testEnv } from "./env.ts";
import { FakeModal } from "./fake-modal.ts";
import { Browser, clean, person, workerOnline } from "./helpers.ts";

const fake = new FakeModal();
let boss: Awaited<ReturnType<typeof person>>;
beforeAll(() => fake.listen(MODAL_PORT));
afterAll(() => fake.close());
beforeEach(async () => {
  rmSync(testEnv.STORAGE_DIR, { recursive: true, force: true });
  await clean();
  fake.reset();
  boss = await person("boss@example.com", "admin");
  await workerOnline(["preview", "balanced"]);
  const row = await storeConnection("modal", { tokenId: "ak-test", tokenSecret: "as-test", proxyId: "wk-test", proxySecret: "ws-test" }, { url: `http://127.0.0.1:${MODAL_PORT}/` }, boss.id);
  await reportConnection("modal", row.version, { state: "ok" });
});

const read = async (id: string) => (await db.select().from(render).where(eq(render.id, id)))[0]!;
const paid = async (id: string) => (await db.select().from(cost).where(eq(cost.renderId, id)))[0]!;
async function start() {
  const made = await createRender(boss.person, "preview");
  if ("error" in made) throw new Error(made.error);
  return made.id;
}
async function finish(id: string, limit = 30) { while (limit-- && (await step(id))); return read(id); }

test("a render goes from start to a private, seekable video", async () => {
  const id = await start(), done = await finish(id);
  expect(done).toMatchObject({ state: "done", frames: 139, hardware: "cpu", error: null });
  expect(await db.select().from(renderPart)).toHaveLength(10);
  expect((await paid(id)).actualMicros).toBe(Math.ceil((10 * 50 + 139 * 22) * 141));

  const url = `/renders/${id}/video`;
  expect((await new Browser().go(url)).status).toBe(302);
  const member = (await person("ana@example.com", "user")).browser;
  const whole = await member.go(url);
  expect(Buffer.from(await whole.arrayBuffer()).equals(fake.video)).toBe(true);
  const bit = await member.go(url, { headers: { range: "bytes=10-19" } });
  expect([bit.status, bit.headers.get("content-range"), Buffer.from(await bit.arrayBuffer()).equals(fake.video.subarray(10, 20))]).toEqual([206, `bytes 10-19/${fake.video.length}`, true]);
  expect(Buffer.from(await (await member.go(url, { headers: { range: "bytes=-5" } })).arrayBuffer()).equals(fake.video.subarray(-5))).toBe(true);
  expect((await member.go(url, { headers: { range: `bytes=${fake.video.length}-` } })).status).toBe(416);
  expect(await (await member.go(`/renders/${id}`)).text()).toContain("Ready");
});

test("members can watch but not start or cancel", async () => {
  const id = await start(), member = (await person("ana@example.com", "user")).browser;
  const page = await (await member.go("/renders")).text();
  expect(page).toContain("Demo scene");
  expect(page).not.toContain("Start render");
  expect((await member.go("/renders", { form: { quality: "preview" } })).status).toBe(403);
  expect((await member.go(`/renders/${id}`, { form: {} })).status).toBe(403);
  expect((await read(id)).cancelRequested).toBe(false);
});

test("an admin starts a render from the page", async () => {
  const r = await boss.browser.go("/renders", { form: { quality: "preview" } });
  expect(r.headers.get("location")).toMatch(/^\/renders\/[0-9a-f-]{36}$/);
  expect((await boss.browser.go("/renders", { form: { quality: "ultra" } })).status).toBe(400);
});

test("two clicks at once start one render", async () => {
  const made = await Promise.all(Array.from({ length: 6 }, () => createRender(boss.person, "preview")));
  expect(made.filter((m) => "id" in m)).toHaveLength(1);
});

test("the spending limit counts reservations and real costs", async () => {
  await saveSettings({ monthlyLimitUsd: 2 });
  await finish(await start());
  // The first cost about $0.50, so a second could pass $2.
  expect(await createRender(boss.person, "preview")).toEqual({ error: expect.stringContaining("monthly spending limit") });
  expect(await db.select().from(render)).toHaveLength(1);
});

test("nothing starts without a worker, a connection or the right hardware", async () => {
  expect(await createRender(boss.person, "final")).toMatchObject({ error: expect.stringContaining("graphics card") });
  await workerOnline([], "Modal is not connected yet.");
  expect(await createRender(boss.person, "preview")).toEqual({ error: "Modal is not connected yet." });
  await workerOnline();
  await db.execute(sql`update worker_status set seen_at = now() - interval '5 minutes'`);
  expect(await createRender(boss.person, "preview")).toEqual({ error: "The background worker is not running." });
});

test("our limits are the renderer's own, so a reservation is never too small", () => {
  const cases = (["preview", "balanced", "final"] as const).flatMap((quality) => (["cpu", "T4"] as const).flatMap((hardware) => [1, 18, 180].map((frames) => ({ quality, hardware, frames }))));
  const code = `import json, sys; sys.path.insert(0, "modal"); import studio
print(json.dumps([[studio.draw_limit(c["quality"], c["hardware"], c["frames"]) for c in json.loads(sys.argv[1])],
 [sum(t["limit"] * studio.TUNING["microsPerSecond"][p["hardware"]] for t in p["tasks"]) + studio.redo_limit(len(p["tasks"])) * max(t["limit"] for t in p["tasks"]) * studio.TUNING["microsPerSecond"][p["hardware"]] + p["last"]["limit"] * 36
  for gpu in (False, True) for p in [studio.plan("job", {"kind": "stills", "input": {"quality": "preview", "times": list(range(23)), "checks": True}}, gpu), studio.plan("render", {"quality": "balanced", "frames": 1801, "parts": 97}, gpu)]]]))`;
  const [limits, [stills, film, stillsGpu, filmGpu]] = JSON.parse(execFileSync("python3", ["-B", "-c", code, JSON.stringify(cases)], { encoding: "utf8" })) as [number[], [number, number, number, number]];
  expect(cases.map((c) => drawLimit(c.quality, c.hardware, c.frames))).toEqual(limits);
  expect(jobReserve("stills", { times: Array(23).fill(1), quality: "preview", checks: true })).toBeGreaterThanOrEqual(Math.max(stills, stillsGpu));
  for (const [hardware, real] of [["cpu", film], ["T4", filmGpu]] as const) {
    const ours = renderReserve("balanced", hardware, 1801, 97);
    expect(ours).toBeGreaterThanOrEqual(real);
    expect(ours).toBeLessThan(real * 1.1);
  }
});

test("a film is drawn once per id, reserved at its real size and left on Modal", async () => {
  const [made] = await db.insert(video).values({ topic: "The keeper" }).returning(), id = crypto.randomUUID(), data = Buffer.from("bundle");
  const film = { id, videoId: made!.id, bundle: createHash("sha256").update(data).digest("hex"), frames: 1501, quality: "balanced" as const, by: boss.id };
  await modal.putBundle(film.bundle, data);
  expect(await Promise.all([createEpisodeRender(film), createEpisodeRender(film)])).toEqual([{ id }, { id }]);
  const parts = partsFor("balanced", "cpu", 1501);
  expect(parts).toBe(100);
  expect(await db.select().from(cost)).toMatchObject([{ key: `render:${id}`, videoId: made!.id, reservedMicros: price("balanced", "cpu", 1501, parts).reserve }]);
  fake.speed = 9;
  expect(await finish(id)).toMatchObject({ state: "done", frames: 1501, partCount: 100 });
  expect((await paid(id)).actualMicros).toBeGreaterThan(0);
  expect(existsSync(videoPath(id))).toBe(false);
  // It belongs to the page of its video, not to the test renders.
  expect((await boss.browser.go(`/renders/${id}`)).status).toBe(404);
  expect(await (await boss.browser.go("/renders")).text()).not.toContain(id);

  const other = { ...film, id: crypto.randomUUID() };
  expect(await createEpisodeRender({ ...other, quality: "final" })).toMatchObject({ error: expect.stringContaining("Settings") });
  await saveSettings({ monthlyLimitUsd: 5 });
  await expect(createEpisodeRender(other)).rejects.toThrow("monthly spending limit");
  await workerOnline([], "Modal did not answer.");
  await expect(createEpisodeRender(other)).rejects.toBeInstanceOf(ModalError);
  expect(await db.select().from(render)).toHaveLength(1);
});

test("graphics cards switch on final quality and their own price", async () => {
  expect(await modal.qualities()).toEqual(["preview", "balanced"]);
  fake.gpu = true;
  expect(await modal.qualities()).toEqual(["preview", "balanced", "final"]);
  await workerOnline(["preview", "balanced", "final"]);
  const made = await createRender(boss.person, "final") as { id: string };
  expect((await paid(made.id)).reservedMicros).toBe(price("final", "T4").reserve);
  expect(await finish(made.id)).toMatchObject({ state: "done", hardware: "T4" });
  expect((await paid(made.id)).actualMicros).toBe(Math.ceil((10 * 50 + 139 * 22) * 291));
  expect((await getConnection("modal"))!.secret).not.toContain("ws-test");
});

test("cancelling before and during a render", async () => {
  const early = await start();
  await requestCancel(boss.person, early);
  expect(await finish(early)).toMatchObject({ state: "cancelled" });
  expect([(await paid(early)).actualMicros, fake.starts.length]).toEqual([0, 0]);

  const late = await start();
  await step(late); await step(late);
  expect((await boss.browser.go(`/renders/${late}`, { form: {} })).status).toBe(200);
  expect(await finish(late)).toMatchObject({ state: "cancelled" });
  expect(fake.cancels).toEqual([late]);
  expect((await paid(late)).actualMicros).toBeGreaterThan(0);
  expect(await requestCancel(boss.person, late)).toBe(false);
});

test("a failed part fails the render and shows why", async () => {
  fake.mode = "part-fails";
  const id = await start();
  expect(await finish(id)).toMatchObject({ state: "failed", error: "Part 4 could not be drawn." });
  expect((await paid(id)).actualMicros).toBeGreaterThan(0);
  expect(await (await boss.browser.go(`/renders/${id}`)).text()).toContain("Part 4 could not be drawn.");
});

test("a refused render costs nothing", async () => {
  fake.mode = "reject";
  const id = await start();
  expect(await finish(id)).toMatchObject({ state: "failed", error: "This quality is not available." });
  expect((await paid(id)).actualMicros).toBe(0);
});

test("short outages are survived; long ones stop and keep the reservation", async () => {
  const id = await start();
  await step(id); await step(id);
  fake.mode = "down";
  expect(await step(id)).toBe(true);
  expect((await read(id)).lostSince).not.toBeNull();
  fake.mode = "ok";
  expect(await finish(id)).toMatchObject({ state: "done", lostSince: null });

  const lost = await start();
  await step(lost);
  fake.mode = "down";
  await step(lost);
  await db.update(render).set({ lostSince: new Date(Date.now() - 16 * 60_000) }).where(eq(render.id, lost));
  expect(await step(lost)).toBe(false);
  expect(await read(lost)).toMatchObject({ state: "failed" });
  expect((await paid(lost)).actualMicros).toBeNull();
});

test("a damaged video is never shown", async () => {
  const id = await start();
  fake.mode = "corrupt";
  await finish(id, 8);
  expect((await read(id)).state).toBe("collecting");
  expect(existsSync(videoPath(id))).toBe(false);
  fake.mode = "ok";
  expect((await finish(id)).state).toBe("done");
});

test("killing the worker in the middle resumes the same render", async () => {
  await db.execute(sql`delete from worker_status`);
  fake.speed = 5;
  const launch = () => spawn("node", ["build/worker/index.js"], { env: { ...process.env, ...testEnv }, stdio: ["ignore", "ignore", "inherit"] });
  const until = async (check: () => Promise<boolean>) => { for (let i = 0; i < 120; i++) { if (await check()) return; await new Promise((ok) => setTimeout(ok, 250)); } throw new Error("took too long"); };
  let worker: ChildProcess = launch();
  try {
    await until(async () => (await db.execute(sql`select 1 from worker_status where problem is null`)).rows.length > 0);
    const id = await start();
    // No wake-up from the web app here: the worker must find it alone after the restart.
    worker.kill("SIGKILL");
    worker = launch();
    await until(async () => (await read(id)).frames > 0);
    worker.kill("SIGKILL");
    const before = (await read(id)).frames;
    expect(before).toBeLessThan(139);
    worker = launch();
    await until(async () => (await read(id)).state === "done");
    expect(fake.starts).toEqual([id]);
  } finally { worker.kill("SIGKILL"); }
}, 90_000);
