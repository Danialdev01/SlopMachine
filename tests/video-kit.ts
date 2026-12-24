import { rmSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import type { Script } from "../server/types.ts";
import { reportConnection, saveSettings, storeConnection } from "../server/connections.ts";
import { db } from "../server/db/index.ts";
import { user, video, workerStatus, type Quality } from "../server/db/schema.ts";
import { createVideo, currentStep, dataOf, type Question, stampOf } from "../server/videos.ts";
import { CAST_FILES, CATALOG } from "../worker/pipeline/prompts.ts";
import { testEnv } from "./env.ts";
import type { FakeAnswer, FakeCodex } from "./fake-codex.ts";
import { GOOD_KEY } from "./fake-elevenlabs.ts";

/* A complete video with stand-ins: what Codex answers, and helpers that play the admin. */

const LINE = "The quiet keeper walked down the stairs and put a brass lamp beside the frozen door";
export const goodScript = () => ({
  title: "The keeper who switched off the light", world: "harbour", cast: ["captain", "granny"], plan: "Line by line: the keeper, the lamp, the switch. ".repeat(4),
  lines: ["A lighthouse keeper switched off his own light on the worst night of the year.", ...Array.from({ length: 11 }, () => `${LINE}.`), "The dark had saved them all."].map((text) => ({ text })),
  facts: [1, 2].map((n) => ({ claim: `Claim ${n}`, sources: [{ title: "Archive", url: `https://archive.example.org/${n}` }, { title: "Paper", url: `https://paper.example.net/${n}` }] })),
  publish: { titles: ["One", "Two", "Three"], description: "What really happened.", tags: ["history", "sea", "light"] },
});
export const goodSound = () => ({
  music: { prompt: "Tense strings", startAt: 0, dips: [{ word: 90, seconds: 1.4 }] },
  cues: Array.from({ length: 30 }, (_, i) => ({ file: `cue-${i}.mp3`, prompt: `Sound number ${i}`, word: i * 5, kind: i % 10 ? "hit" : "bed", db: -12, seconds: i % 2 ? 1 : null })),
});
export const goodFilm = (done = true) => ({ summary: "The harbour stands.", stills: [0, 1, 30], done, problems: [] as string[], thumbnailTime: 12.5 });

type Kind = "script" | "film" | "sound";
export const kindOf = (job: { schema: Record<string, unknown> }): Kind => { const names = Object.keys(job.schema.properties as object); return names.includes("lines") ? "script" : names.includes("cues") ? "sound" : "film"; };
export const answering = (more: Partial<Record<Kind, () => FakeAnswer>> = {}) => (job: { schema: Record<string, unknown>; prompt: string }): FakeAnswer => {
  const kind = kindOf(job);
  return more[kind]?.() ?? { output: { script: goodScript, sound: goodSound, film: goodFilm }[kind]() };
};

/** The small part of the pack that the app itself reads, with invented rows. */
export function givePack(fake: FakeCodex) {
  const files: Record<string, string> = {
    [CATALOG]: "# Catalog\n\n## Places\n\n| id | what | use when | module (demo) | preview |\n|---|---|---|---|---|\n| `harbour` | Sea and jetty | ships | `sets/harbour.js` | x |\n| `kitchen` | A kitchen | home | `sets/kitchen.js` | x |\n\n## Characters\n\n| id | what | use when |\n|---|---|---|\n| `cast_pack` | People | always |\n",
    [CAST_FILES[0]!]: "export const CAST = { hero: HERO, captain: CAPTAIN };", [CAST_FILES[1]!]: "export const CAST_CIVIL = {\n  granny: GRANNY, kid: KID,\n};", [CAST_FILES[2]!]: "export const CAST_MILITARY = { king: KING };",
  };
  const set = fake.projects.set.bind(fake.projects);
  fake.projects.set = (id, value) => { for (const [name, text] of Object.entries(files)) value.set(name, Buffer.from(text)); return set(id, value); };
}

export async function cleanVideos() {
  rmSync(testEnv.STORAGE_DIR, { recursive: true, force: true });
  await db.execute(sql`truncate "user", session, account, sign_in_failure, video, render, cost, connection, setting, worker_status cascade`);
}

/** An admin whose services are all connected. `connect` may be false to test what is missing. */
export async function ready(fake: FakeCodex, id = "boss", connect = true) {
  await db.insert(user).values({ id, name: id, email: `${id}@example.com`, role: "admin", mustChangePassword: false }).onConflictDoNothing();
  if (connect) await connectAll(fake, id);
  return { id, name: id, email: `${id}@example.com`, isAdmin: true };
}
export async function connectAll(fake: FakeCodex, id: string, modalUrl = "") {
  fake.signIn(id);
  const worker = { seenAt: new Date(), qualities: ["preview", "balanced"] as Quality[], problem: null };
  await db.insert(workerStatus).values({ id: "main", ...worker }).onConflictDoUpdate({ target: workerStatus.id, set: worker });
  const made = [
    await storeConnection("pack", null, { packVersion: "1.2.1" }, id), await storeConnection("elevenlabs", { apiKey: GOOD_KEY }, {}, id),
    await storeConnection("modal", { tokenId: "ak-test", tokenSecret: "as-test", proxyId: "wk-test", proxySecret: "ws-test" }, { url: modalUrl }, id),
  ];
  for (const row of made) await reportConnection(row.id, row.version, { state: "ok" });
  await saveSettings({ voiceId: "abcdefghij1234567890", voiceName: "Studio voice", monthlyLimitUsd: 1000 });
}

export async function newVideo(person: Parameters<typeof createVideo>[0], notes = "") {
  const id = crypto.randomUUID(), made = await createVideo(person, { id, topic: "The keeper who switched off his light", notes });
  if ("error" in made) throw new Error(made.error);
  return id;
}
export async function look(id: string) {
  const [row] = await db.select().from(video).where(eq(video.id, id)), step = await currentStep(db, row!);
  return { ...row!, round: step.round, data: dataOf(step), stepState: step.state };
}
export async function questionOf(id: string): Promise<Question> {
  const now = await look(id);
  return { stage: now.stage!, round: now.round, stamp: stampOf(now.script as Script) };
}
