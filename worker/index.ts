import { writeFile } from "node:fs/promises";
import { inArray } from "drizzle-orm";
import { db, pool } from "../server/db/index.ts";
import { render, workerStatus, type Quality } from "../server/db/schema.ts";
import { modal, modalReady } from "../server/modal.ts";
import { queue, QUEUE, VIDEO_QUEUE, wake, wakeVideo } from "../server/queue.ts";
import { ACTIVE } from "../app/render-state.ts";
import { sweepVideos, tick } from "./pipeline/index.ts";
import { renewRenderer } from "./modal-setup.ts";
import { startSetup } from "./setup.ts";
import { step } from "./steps.ts";

const CHECK_EVERY = Number(process.env.WORKER_CHECK_SECONDS ?? 5);
let offer: { qualities: Quality[]; problem: string | null } = { qualities: [], problem: "Checking the connection to Modal." };

async function lookAtModal() {
  if (!(await modalReady().catch(() => false))) offer = { qualities: [], problem: "Modal is not connected yet." };
  else {
    try { offer = { qualities: await modal.qualities(), problem: null }; }
    catch (error) { offer = { qualities: [], problem: error instanceof Error ? error.message : "Modal cannot be reached." }; }
  }
}

async function beat() {
  const values = { seenAt: new Date(), ...offer };
  await db.insert(workerStatus).values({ id: "main", ...values }).onConflictDoUpdate({ target: workerStatus.id, set: values });
  // The container health check looks at the age of this file.
  await writeFile("/tmp/slopmachine-worker", "").catch(() => {});
}

/** Picks up renders whose next job was lost, for example after a restart. Duplicates are ignored by the queue. */
async function sweep() {
  for (const { id } of await db.select({ id: render.id }).from(render).where(inArray(render.state, ACTIVE))) await wake(id);
}

const boss = await queue({ worker: true });
// There is one worker, so anything still marked as running belongs to one that stopped. The sweep below adds the jobs again.
await boss.deleteAllJobs(QUEUE);
await boss.deleteAllJobs(VIDEO_QUEUE);
await boss.work<{ id: string }>(QUEUE, { pollingIntervalSeconds: 1, batchSize: 1 }, async ([job]) => {
  if (job && (await step(job.data.id))) await wake(job.data.id, CHECK_EVERY);
});
// Several videos may be worked on at once, for example while one waits for its music.
await boss.work<{ id: string }>(VIDEO_QUEUE, { pollingIntervalSeconds: 1, batchSize: 1, localConcurrency: 3 }, async ([job]) => {
  const next = job ? await tick(job.data.id) : null;
  if (next !== null) await wakeVideo(job!.data.id, next);
});
await startSetup(boss);

const quietly = (task: () => Promise<unknown>) => () => void task().catch((error) => console.error("worker:", error instanceof Error ? error.message : "unknown error"));
await lookAtModal();
await beat();
await sweep();
await sweepVideos();
quietly(renewRenderer)();
const timers = [setInterval(quietly(beat), 15_000), setInterval(quietly(lookAtModal), 60_000), setInterval(quietly(sweep), 30_000), setInterval(quietly(sweepVideos), 30_000)];
console.log("Worker ready.");

let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    timers.forEach(clearInterval);
    await boss.stop({ graceful: true, timeout: 8_000 }).catch(() => {});
    await pool.end().catch(() => {});
    process.exit(0);
  });
}
