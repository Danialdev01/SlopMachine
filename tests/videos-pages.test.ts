import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { db } from "../server/db/index.ts";
import { video, videoFile, videoStep } from "../server/db/schema.ts";
import { stampOf, videoDir } from "../server/videos.ts";
import { CODEX_PORT } from "./env.ts";
import { FakeCodex } from "./fake-codex.ts";
import { Browser, person } from "./helpers.ts";
import { cleanVideos, connectAll, goodScript, look, newVideo } from "./video-kit.ts";

/* Needs the built app, like the other page tests. */

const codex = new FakeCodex(), film = Buffer.from(Array.from({ length: 500 }, (_, i) => i % 251));
let boss: Awaited<ReturnType<typeof person>>, member: Browser;
beforeAll(() => codex.listen(CODEX_PORT));
afterAll(() => codex.close());
beforeEach(async () => {
  await cleanVideos();
  codex.reset();
  boss = await person("boss@example.com", "admin");
  member = (await person("ana@example.com", "user")).browser;
  await connectAll(codex, boss.id);
});
const html = async (browser: Browser, url: string) => (await browser.go(url)).text();

async function withFiles(state: "waiting" | "done") {
  const id = await newVideo(boss.person), made = goodScript();
  const script = { ...made, lines: made.lines.map(({ text }, i) => ({ id: `l${i + 1}`, text })) };
  await db.update(video).set({ state, stage: state === "waiting" ? "final" : null, step: "finish", title: "The dark lighthouse", script });
  await db.insert(videoStep).values({ videoId: id, step: "finish", round: 1 });
  for (const [name, kind] of [["final.mp4", "final"], ["thumbnail.jpg", "thumbnail"], ["vo.mp3", "voice"], ["stills/scenes-1-still-01.jpg", "still"]] as const) {
    const file = path.join(videoDir(id), name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, film);
    await db.insert(videoFile).values({ videoId: id, name, kind, sizeBytes: film.length, sha256: "ab".repeat(32) });
  }
  return id;
}

test("the start page tells an admin what is missing and starts a video", async () => {
  codex.accounts.clear();
  expect(await html(boss.browser, "/")).toContain("Sign in to Codex");
  codex.signIn(boss.id);
  const page = await html(boss.browser, "/"), id = /name="id" value="([0-9a-f-]+)"/.exec(page)![1]!;
  expect(page).not.toContain("Before you start");
  const made = await boss.browser.go("/?index", { form: { id, topic: "The keeper who left" } });
  expect(made.headers.get("location")).toBe(`/videos/${id}`);
  expect(await html(boss.browser, `/videos/${id}`)).toContain("Writing the script");
});

test("members see progress and finished work, and nothing else", async () => {
  const id = await withFiles("waiting"), url = `/videos/${id}`;
  await db.update(videoStep).set({ data: { problems: ["secret problem"] } });
  const page = await html(member, url);
  expect(page).toContain("Waiting for approval");
  for (const hidden of ["secret problem", "archive.example.org", "Approve video", "final.mp4", "his light"]) expect(page).not.toContain(hidden);
  expect(await html(member, "/")).not.toContain("New video</h2>");
  expect((await member.go("/?index", { form: { id: crypto.randomUUID(), topic: "A long topic" } })).status).toBe(403);
  expect((await member.go(url, { form: { intent: "cancel" } })).status).toBe(403);
  for (const name of ["final.mp4", "thumbnail.jpg", "vo.mp3"]) expect((await member.go(`${url}/files/${name}`)).status).toBe(404);
  await db.update(video).set({ state: "done", stage: null });
  expect(await html(member, url)).toContain("Download video");
  for (const [name, status] of [["final.mp4", 200], ["thumbnail.jpg", 200], ["vo.mp3", 404], ["stills/scenes-1-still-01.jpg", 404]] as const) expect((await member.go(`${url}/files/${name}`)).status, name).toBe(status);
});

test("files need a sign-in, support ranges and stay inside the folder", async () => {
  const id = await withFiles("done"), url = `/videos/${id}/files/final.mp4`;
  expect((await new Browser().go(url)).status).toBe(302);
  const part = await boss.browser.go(url, { headers: { range: "bytes=10-19" } });
  expect([part.status, part.headers.get("content-range"), part.headers.get("x-content-type-options")]).toEqual([206, "bytes 10-19/500", "nosniff"]);
  expect(Buffer.from(await part.arrayBuffer()).equals(film.subarray(10, 20))).toBe(true);
  expect((await boss.browser.go(url, { headers: { range: "bytes=500-" } })).status).toBe(416);
  expect((await boss.browser.go(`${url}?download`)).headers.get("content-disposition")).toBe('attachment; filename="the-dark-lighthouse.mp4"');
  for (const name of ["work/take-1.mp3", "..%2F..%2Fpack%2Fupload.zip", "nothing.mp4"]) expect((await boss.browser.go(`/videos/${id}/files/${name}`)).status).toBe(404);
});

test("the script page sends its lines with the decision", async () => {
  const id = await newVideo(boss.person), made = goodScript();
  await db.update(video).set({ state: "waiting", stage: "script", script: { ...made, lines: made.lines.map(({ text }, i) => ({ id: `l${i + 1}`, text })) } });
  const page = await html(boss.browser, `/videos/${id}`);
  for (const text of ["Approve script", "https://archive.example.org/1", "Check the facts again"]) expect(page).toContain(text);
  const stamp = stampOf((await look(id)).script);
  expect((await boss.browser.go(`/videos/${id}`, { form: { intent: "approve", stage: "script", round: "1", stamp: "old" } })).status).toBe(409);
  expect((await boss.browser.go(`/videos/${id}`, { form: { intent: "approve", stage: "script", round: "1", stamp } })).status).toBe(200);
  expect(await look(id)).toMatchObject({ step: "voice", state: "working" });
});
