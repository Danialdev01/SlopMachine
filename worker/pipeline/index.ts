import { readdir, rm } from "node:fs/promises";
import path from "node:path";
import { and, eq, inArray, lte, or, sql } from "drizzle-orm";
import { isActive } from "../../app/render-state.ts";
import { codex, CodexError } from "../../server/codex.ts";
import { db } from "../../server/db/index.ts";
import { render, video, videoStep, type Video, type VideoStep } from "../../server/db/schema.ts";
import { ElevenLabsError } from "../../server/elevenlabs.ts";
import { env } from "../../server/env.ts";
import { jobCost, modal, ModalError } from "../../server/modal.ts";
import { wake, wakeVideo } from "../../server/queue.ts";
import { OverLimit, settleCost } from "../../server/spending.ts";
import { currentStep, dataOf, ENDED, isVideoId, videoDir } from "../../server/videos.ts";
import { Fail, Pause, Run, Wait } from "./run.ts";
import { STEP } from "./steps.ts";

const GIVE_UP_MS = 15 * 60_000, AGAIN = Number(process.env.WORKER_CHECK_SECONDS ?? 15);
const busy = new Set<string>();

/** Moves a video on as far as it goes now. Returns the seconds until the next look, or null when it waits for something else. */
export async function tick(id: string): Promise<number | null> {
  if (busy.has(id)) return AGAIN;
  busy.add(id);
  try {
    let [row] = await db.select().from(video).where(eq(video.id, id));
    if (!row || ENDED.includes(row.state)) return null;
    if (row.cancelRequested) return await stop(row);
    if (row.state === "paused" && row.resumeAt && row.resumeAt.getTime() <= Date.now()) {
      [row] = await db.update(video).set({ state: "working", problem: null, resumeAt: null, updatedAt: new Date() })
        .where(and(eq(video.id, id), eq(video.state, "paused"), lte(video.resumeAt, new Date()))).returning();
    }
    if (row?.state !== "working") return null;
    return await advance(row, await currentStep(db, row));
  } finally { busy.delete(id); }
}

async function advance(row: Video, step: VideoStep): Promise<number | null> {
  const run = new Run(row, step);
  const contact = async () => { if (run.data.lostSince) { delete run.data.lostSince; await run.save(); } };
  try {
    await STEP[step.step](run);
    return 0;
  } catch (error) {
    if (error instanceof Wait) { await contact(); return error.seconds; }
    if (error instanceof Pause) await run.pause(error.message, error.resumeAt);
    else if (error instanceof OverLimit) await run.pause(error.message, null);
    else if (error instanceof Fail) await run.fail(error.message, error.ask);
    else if (error instanceof ElevenLabsError && error.refused) await (error.problem === "request" && step.step === "sound" ? run.fail(error.message, "round") : run.pause(error.message, null));
    else if ((error instanceof ModalError || error instanceof CodexError) && error.refused) await (error.status === 401 || error.status === 403 ? run.pause(error.message, null) : run.fail(error.message));
    else return trouble(run, error);
    return null;
  }
}

/** A service that does not answer is tried again for 15 minutes. Its job keeps its id, so going on later never starts it twice. */
async function trouble(run: Run, error: unknown) {
  const known = error instanceof ModalError || error instanceof CodexError || error instanceof ElevenLabsError;
  console.error(`video ${run.id}, ${run.step.step}:`, error instanceof Error ? error.message : "unknown error");
  const message = known ? error.message : "Something went wrong in the worker.";
  const since = (run.data.lostSince ??= new Date().toISOString());
  if (Date.now() - new Date(since).getTime() < GIVE_UP_MS) {
    await run.save();
    await run.say(`${message} Trying again.`);
    return AGAIN;
  }
  delete run.data.lostSince;
  await run.save();
  await run.pause(`${message} Press Continue to try again.`, null);
  return null;
}

/** Stops everything that was started for a video. A service that stays away for 15 minutes is given up on, and its reservation stays counted. */
async function stop(row: Video): Promise<number | null> {
  const step = await currentStep(db, row), run = new Run(row, step), open = run.data.open ?? {};
  const hopeless = Date.now() - row.updatedAt.getTime() > GIVE_UP_MS;
  for (const [name, job] of Object.entries(open)) {
    try {
      if (job.on === "codex") await unlessUnknown(codex.cancelJob(job.id));
      else if (job.on === "modal") {
        const known = await unlessUnknown(modal.cancelJob(job.id));
        await settleCost(`modal:${job.id}`, known ? jobCost(await modal.job(job.id)) : 0);
      } else if (!(await stopRender(job.id))) return AGAIN;
    } catch (error) {
      console.error(`stopping video ${row.id}:`, error instanceof Error ? error.message : "unknown error");
      if (!hopeless) return AGAIN;
    }
    delete open[name];
    await run.save();
  }
  await db.transaction(async (tx) => {
    await tx.update(videoStep).set({ state: "failed", error: "Cancelled", finishedAt: new Date() }).where(and(eq(videoStep.videoId, row.id), eq(videoStep.state, "running")));
    await tx.update(video).set({ state: "cancelled", stage: null, activity: null, problem: null, resumeAt: null, finishedAt: new Date(), updatedAt: new Date() }).where(eq(video.id, row.id));
  });
  return null;
}

/** False when the service never got this job. */
async function unlessUnknown(call: Promise<unknown>) {
  try { await call; return true; }
  catch (error) {
    if ((error instanceof CodexError || error instanceof ModalError) && error.status === 404) return false;
    throw error;
  }
}

async function stopRender(id: string) {
  const [row] = await db.update(render).set({ cancelRequested: true }).where(eq(render.id, id)).returning();
  if (!row || !isActive(row.state)) return true;
  await wake(id).catch(() => {});
  return false;
}

/** Finds videos whose next job was lost, and paused ones whose time has come. Then clears up after deleted videos. */
export async function sweepVideos() {
  const rows = await db.select({ id: video.id }).from(video).where(or(
    eq(video.state, "working"), and(eq(video.state, "paused"), lte(video.resumeAt, new Date())),
    and(eq(video.cancelRequested, true), sql`${video.state} not in ('done', 'cancelled')`)));
  for (const { id } of rows) await wakeVideo(id);
  await clearDeleted();
}

export async function clearDeleted() {
  const folders = (await readdir(path.join(env.STORAGE_DIR, "videos")).catch(() => [])).filter(isVideoId);
  if (!folders.length) return;
  const kept = new Set((await db.select({ id: video.id }).from(video).where(inArray(video.id, folders))).map((row) => row.id));
  for (const id of folders) {
    if (kept.has(id)) continue;
    try { await unlessUnknown(codex.removeProject(id)); }
    catch { continue; } // The folder stays, so the next sweep tries again.
    await rm(videoDir(id), { recursive: true, force: true });
  }
}
