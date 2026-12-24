import { createHash } from "node:crypto";
import path from "node:path";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Person } from "./auth.ts";
import { codex } from "./codex.ts";
import { getConnection, getSettings } from "./connections.ts";
import { db, type Tx } from "./db/index.ts";
import { approval, cost, render, user, video, videoFile, videoStep, workerStatus, type Video, type VideoStep } from "./db/schema.ts";
import { env } from "./env.ts";
import { wakeVideo } from "./queue.ts";
import type { Script, ServiceId, Stage, StepName } from "./types.ts";

export type Check = { name: string; ok: boolean; text: string };
/** What `video_step.data` holds. The worker writes it; pages read the first group. */
export type StepData = {
  /** An admin's notes that started this round. */
  notes?: string;
  /** Only look the facts up again and keep the wording. */
  recheck?: boolean;
  /** Which automatic round this is since the last time a person decided. */
  turn?: number;
  problems?: string[];
  checks?: Check[];
  pictures?: string[];
  /** When in the film each picture is, in seconds. */
  times?: number[];
  summary?: string;
  /** What pressing the button on a failed video does: pay again, start a new round, or accept the open problems. */
  ask?: "paid" | "round" | "checks";

  /** Results of finished phases, by name. */
  done?: Record<string, unknown>;
  /** Outside jobs that were given an id and may be running. */
  open?: Record<string, { on: "codex" | "modal" | "render"; id: string; sent?: boolean; api?: boolean }>;
  tries?: Record<string, number>;
  /** Paid calls that cannot be repeated safely. "started" without an end means nobody knows whether it was paid. */
  paid?: Record<string, { attempt: number; state: "started" | "done" | "new" }>;
  /** The pictures and check results of the round before this one. */
  before?: { bundle?: string; checks?: Check[]; pictures?: string[]; times?: number[]; review?: string[]; error?: string | null; problems?: string[] };
  lostSince?: string;
};

export const videoDir = (id: string) => path.join(env.STORAGE_DIR, "videos", id);
export const isVideoId = (id: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
/** Changes when the script changes, so a decision always belongs to the text that was on the screen. */
export const stampOf = (script: Script | null) => createHash("sha256").update(JSON.stringify(script)).digest("hex").slice(0, 16);
export const dataOf = (step: VideoStep) => step.data as StepData;
export const ENDED: Video["state"][] = ["done", "cancelled"];

class Refused extends Error {}
export type Answer = { ok: true } | { error: string };

const seenSignedIn = new Map<string, number>();
/** Asking Codex takes a moment, so a sign-in that was seen counts for a minute. The worker notices when it ends sooner. */
async function signedIn(account: string) {
  if (Date.now() - (seenSignedIn.get(account) ?? 0) < 60_000) return true;
  const { state } = await Promise.race([codex.account(account), new Promise<never>((_, late) => setTimeout(late, 10_000, new Error("slow")).unref())]);
  if (state !== "signed_in") return false;
  seenSignedIn.set(account, Date.now());
  return true;
}

export type Missing = { id: ServiceId | "codex" | "voice" | "worker"; text: string; href: string | null };
/** Everything that has to be fixed before a video can be started. */
export async function missing(person: Person): Promise<Missing[]> {
  const list: Missing[] = [];
  const names = { pack: "Upload the skill pack", modal: "Connect Modal, which draws the video", elevenlabs: "Connect ElevenLabs, which makes the voice and sounds" } as const;
  for (const id of ["pack", "modal", "elevenlabs"] as const) {
    const row = await getConnection(id);
    if (row?.state === "ok") continue;
    const why = row?.state === "checking" ? "It is being checked right now." : row?.state === "problem" ? row.problem ?? "" : "";
    list.push({ id, text: `${names[id]}.${why && ` ${why}`}`, href: "/connections" });
  }
  try {
    if (!(await signedIn(person.id))) list.push({ id: "codex", text: "Sign in to Codex with your ChatGPT plan.", href: "/connections" });
  } catch {
    list.push({ id: "codex", text: "The Codex service is not answering.", href: "/connections" });
  }
  if (!(await getSettings()).voiceId) list.push({ id: "voice", text: "Choose a voice.", href: "/settings" });
  const [worker] = await db.select({ alive: sql<boolean>`${workerStatus.seenAt} > now() - interval '60 seconds'` }).from(workerStatus).where(eq(workerStatus.id, "main"));
  if (!worker?.alive) list.push({ id: "worker", text: "The background worker is not running.", href: null });
  return list;
}

/** `id` comes from the form, so sending the same form twice makes one video. */
export async function createVideo(person: Person, input: { id: string; topic: string; notes?: string }): Promise<{ id: string } | { error: string }> {
  if (!person.isAdmin) return { error: "Only an admin can start videos." };
  const topic = input.topic.trim(), notes = input.notes?.trim();
  if (!isVideoId(input.id)) return { error: "Reload the page and try again." };
  if (topic.length < 5) return { error: "Describe the topic in a few words." };
  if (topic.length > 500) return { error: "Keep the topic under 500 characters. The notes have more room." };
  if (notes && notes.length > 4000) return { error: "Keep the notes under 4,000 characters." };
  const [first] = await missing(person);
  if (first) return { error: first.text };
  await db.transaction(async (tx) => {
    const made = await tx.insert(video).values({ id: input.id, topic, createdBy: person.id, activity: "Waiting to start" }).onConflictDoNothing().returning({ id: video.id });
    if (made.length) await tx.insert(videoStep).values({ videoId: input.id, step: "script", round: 1, data: notes ? { notes } : {} });
  });
  await wakeVideo(input.id).catch(() => {});
  return { id: input.id };
}

export async function listVideos() {
  const thumbnail = sql<boolean>`exists (select 1 from ${videoFile} f where f.video_id = ${video.id} and f.kind = 'thumbnail')`;
  return db.select({ id: video.id, topic: video.topic, title: video.title, state: video.state, step: video.step, stage: video.stage, cancelRequested: video.cancelRequested, createdAt: video.createdAt, by: user.name, thumbnail })
    .from(video).leftJoin(user, eq(user.id, video.createdBy)).orderBy(desc(video.createdAt)).limit(100);
}

export async function getVideo(id: string) {
  if (!isVideoId(id)) return null;
  const [row] = await db.select({ video, by: user.name }).from(video).leftJoin(user, eq(user.id, video.createdBy)).where(eq(video.id, id));
  if (!row) return null;
  const [steps, files, approvals, costs, renders] = await Promise.all([
    db.select().from(videoStep).where(eq(videoStep.videoId, id)).orderBy(asc(videoStep.startedAt), asc(videoStep.round)),
    db.select().from(videoFile).where(eq(videoFile.videoId, id)).orderBy(asc(videoFile.name)),
    db.select({ stage: approval.stage, approved: approval.approved, notes: approval.notes, at: approval.at, by: user.name }).from(approval).leftJoin(user, eq(user.id, approval.by)).where(eq(approval.videoId, id)).orderBy(asc(approval.at)),
    db.select({
      service: cost.service,
      micros: sql`sum(coalesce(${cost.actualMicros}, ${cost.reservedMicros}))`.mapWith(Number),
      open: sql<boolean>`bool_or(${cost.actualMicros} is null)`,
    }).from(cost).where(eq(cost.videoId, id)).groupBy(cost.service).orderBy(cost.service),
    db.select({ state: render.state, frames: render.frames, totalFrames: render.totalFrames }).from(render).where(eq(render.videoId, id)).orderBy(desc(render.createdAt)).limit(1),
  ]);
  return { ...row, steps, files, approvals, costs, render: renders[0] ?? null };
}

/** The newest round of the step a video is in. */
export async function currentStep(tx: Tx | typeof db, row: Pick<Video, "id" | "step">) {
  const [step] = await tx.select().from(videoStep).where(and(eq(videoStep.videoId, row.id), eq(videoStep.step, row.step))).orderBy(desc(videoStep.round)).limit(1);
  return step!;
}

/** Ends the current round and starts the next one, in the same or another step. Call with the video row locked. */
export async function enterStep(tx: Tx, row: Video, name: StepName, data: StepData = {}) {
  await tx.update(videoStep).set({ state: "done", finishedAt: new Date() }).where(and(eq(videoStep.videoId, row.id), eq(videoStep.state, "running")));
  const [last] = await tx.select({ round: sql`coalesce(max(${videoStep.round}), 0)`.mapWith(Number) }).from(videoStep).where(and(eq(videoStep.videoId, row.id), eq(videoStep.step, name)));
  await tx.insert(videoStep).values({ videoId: row.id, step: name, round: last!.round + 1, data });
  await tx.update(video).set({ state: "working", step: name, stage: null, problem: null, resumeAt: null, activity: null, updatedAt: new Date() }).where(eq(video.id, row.id));
}

/** One change at a time per video. `run` sees the row as it is now and refuses when the page was out of date. */
async function change(person: Person, id: string, run: (tx: Tx, row: Video, step: VideoStep) => Promise<void>): Promise<Answer> {
  if (!person.isAdmin) return { error: "Only an admin can do this." };
  if (!isVideoId(id)) return { error: "This video no longer exists." };
  try {
    await db.transaction(async (tx) => {
      const [row] = await tx.select().from(video).where(eq(video.id, id)).for("update");
      if (!row) throw new Refused("This video no longer exists.");
      await run(tx, row, await currentStep(tx, row));
    });
  } catch (error) {
    if (error instanceof Refused) return { error: error.message };
    throw error;
  }
  // If this fails, the worker finds the video by itself within 30 seconds.
  await wakeVideo(id).catch(() => {});
  return { ok: true };
}

/** Which question a form answered. The round and the stamp must still be the ones on the screen. */
export type Question = { stage: Stage; round: number; stamp?: string };
function checkQuestion(row: Video, step: VideoStep, asked: Question) {
  if (row.state !== "waiting" || row.stage !== asked.stage || step.round !== asked.round || row.cancelRequested) throw new Refused("This was already answered, so nothing changed.");
  if (asked.stage === "script" && asked.stamp !== stampOf(row.script)) throw new Refused("The script was changed in another tab. Check the new text, then answer again.");
}

export const PLAIN = /^[^[\]<>{}*_#|\\]*$/;
function withLines(script: Script, texts: string[]): Script {
  const lines = texts.map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (!lines.length) throw new Refused("The script needs at least one line.");
  if (lines.length > 40 || lines.some((text) => text.length > 500)) throw new Refused("Use at most 40 lines of up to 500 characters.");
  if (lines.some((text) => !PLAIN.test(text))) throw new Refused("Use plain text only. Brackets and other marks would be read aloud.");
  const words = lines.join(" ").split(" ").length;
  if (words < 60 || words > 330) throw new Refused(`The script has ${words} words. A video needs about 180 to 240.`);
  return { ...script, lines: lines.map((text, i) => ({ id: `l${i + 1}`, text })) };
}

export const saveScript = (person: Person, id: string, asked: Question, lines: string[]) => change(person, id, async (tx, row, step) => {
  checkQuestion(row, step, { ...asked, stage: "script" });
  await tx.update(video).set({ script: withLines(row.script!, lines), updatedAt: new Date() }).where(eq(video.id, id));
});

/** `lines` saves the text on the screen first, so pressing Approve never drops an edit. */
export const approve = (person: Person, id: string, asked: Question, lines?: string[]) => change(person, id, async (tx, row, step) => {
  checkQuestion(row, step, asked);
  if (asked.stage === "script" && !row.script) throw new Refused("There is no script to approve.");
  if (asked.stage === "script" && lines) await tx.update(video).set({ script: withLines(row.script!, lines) }).where(eq(video.id, id));
  await tx.insert(approval).values({ videoId: id, stage: asked.stage, approved: true, by: person.id });
  if (asked.stage === "final") {
    await tx.update(videoStep).set({ state: "done", finishedAt: new Date() }).where(and(eq(videoStep.videoId, id), eq(videoStep.state, "running")));
    await tx.update(video).set({ state: "done", stage: null, activity: null, problem: null, finishedAt: new Date(), updatedAt: new Date() }).where(eq(video.id, id));
    return;
  }
  // The film is built in a new conversation: one that has read web pages may not change files.
  if (asked.stage === "script") await tx.update(video).set({ threadId: null }).where(eq(video.id, id));
  await enterStep(tx, row, asked.stage === "script" ? "voice" : "animate", asked.stage === "stills" ? { turn: 1 } : {});
});

/** What the round ended with, for the round after it. */
function shownIn(step: VideoStep): NonNullable<StepData["before"]> {
  const { checks, pictures, times, problems, done, before } = dataOf(step);
  return { checks, pictures, times, problems, review: (done?.review as { review?: string[] } | undefined)?.review ?? before?.review };
}

export type Request = { notes?: string; lines?: string[]; recheck?: boolean; part?: "picture" | "sound" };
export const askChanges = (person: Person, id: string, asked: Question, { notes, lines, recheck, part }: Request) => change(person, id, async (tx, row, step) => {
  checkQuestion(row, step, asked);
  const text = notes?.trim() || (recheck ? "Check the facts again." : "");
  if (!text) throw new Refused("Write what should change.");
  if (text.length > 4000) throw new Refused("Keep the notes under 4,000 characters.");
  if (asked.stage === "final" && !part) throw new Refused("Choose whether the picture or the sound should change.");
  if (asked.stage === "script" && lines) await tx.update(video).set({ script: withLines(row.script!, lines) }).where(eq(video.id, id));
  await tx.insert(approval).values({ videoId: id, stage: asked.stage, approved: false, notes: text, by: person.id });
  const next: StepName = asked.stage === "script" ? "script" : asked.stage === "stills" ? "scenes" : part === "sound" ? "sound" : "animate";
  await enterStep(tx, row, next, { notes: text, turn: 1, ...(recheck ? { recheck } : {}), ...(next === "scenes" ? { before: shownIn(step) } : {}) });
});

export const pauseVideo = (person: Person, id: string) => change(person, id, async (tx, row) => {
  if (row.state !== "working" || row.cancelRequested) throw new Refused("This video is not being worked on right now.");
  await tx.update(video).set({ state: "paused", problem: null, resumeAt: null, updatedAt: new Date() }).where(eq(video.id, id));
});

export const continueVideo = (person: Person, id: string) => change(person, id, async (tx, row) => {
  if (row.state !== "paused" || row.cancelRequested) throw new Refused("This video is not paused any more.");
  await tx.update(video).set({ state: "working", problem: null, resumeAt: null, updatedAt: new Date() }).where(eq(video.id, id));
});

/** The worker stops the outside jobs and then marks the video as cancelled. */
export const cancelVideo = (person: Person, id: string) => change(person, id, async (tx, row) => {
  if (ENDED.includes(row.state)) throw new Refused("This video has already ended.");
  await tx.update(video).set({ cancelRequested: true, updatedAt: new Date() }).where(eq(video.id, id));
});

/** Tries the failed phase again with new ids. Everything finished before it is kept. */
export const retryStep = (person: Person, id: string, round: number) => change(person, id, async (tx, row, step) => {
  if (row.state !== "failed" || step.round !== round || row.cancelRequested) throw new Refused("This was already answered, so nothing changed.");
  const data = dataOf(step);
  if (data.ask === "round" || data.ask === "checks") {
    // Notes were already worked on when the checks ran out of rounds; otherwise the round never got anywhere and starts with them again.
    const { notes, recheck } = data, again = data.ask === "round" && notes ? { notes, ...(recheck ? { recheck } : {}) } : {};
    await enterStep(tx, row, row.step, { turn: 1, ...again, before: { ...shownIn(step), error: row.step === "sound" ? step.error : null } });
    return;
  }
  const paid = Object.fromEntries(Object.entries(data.paid ?? {}).map(([name, call]) => [name, call.state === "started" ? { attempt: call.attempt + 1, state: "new" as const } : call]));
  await tx.update(videoStep).set({ state: "running", error: null, finishedAt: null, data: { ...data, open: {}, tries: {}, paid, ask: undefined, lostSince: undefined } })
    .where(and(eq(videoStep.videoId, id), eq(videoStep.step, step.step), eq(videoStep.round, step.round)));
  await tx.update(video).set({ state: "working", problem: null, resumeAt: null, updatedAt: new Date() }).where(eq(video.id, id));
});

const AFTER: Partial<Record<StepName, StepName>> = { animate: "sound", sound: "render" };
/** Goes on although the checks still show problems. */
export const acceptProblems = (person: Person, id: string, round: number) => change(person, id, async (tx, row, step) => {
  const next = AFTER[row.step];
  if (row.state !== "failed" || step.round !== round || dataOf(step).ask !== "checks" || !next || row.cancelRequested) throw new Refused("This was already answered, so nothing changed.");
  await enterStep(tx, row, next);
});

/** The worker sees the folder without a video and then clears the work folder and the files. */
export async function deleteVideo(person: Person, id: string): Promise<Answer> {
  if (!person.isAdmin) return { error: "Only an admin can do this." };
  if (!isVideoId(id)) return { ok: true };
  return db.transaction(async (tx): Promise<Answer> => {
    const [row] = await tx.select().from(video).where(eq(video.id, id)).for("update");
    if (!row) return { ok: true };
    if (!["done", "cancelled"].includes(row.state)) return { error: "Cancel the video first, then delete it." };
    await tx.delete(video).where(and(eq(video.id, id), inArray(video.state, ENDED)));
    return { ok: true };
  });
}
