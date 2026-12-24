import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../server/db/index.ts";
import { render, renderPart, type Render } from "../server/db/schema.ts";
import { modal, ModalError, type ModalStatus } from "../server/modal.ts";
import { ACTIVE, isActive } from "../app/render-state.ts";
import { settle, videoPath } from "../server/renders.ts";

const GIVE_UP_MS = 15 * 60_000;

/**
 * Does the next single step of a render: submit, check or collect. Each step can safely run again after a crash,
 * because the render's own id is used on Modal and progress is saved before the next step.
 * Returns true while there is more to do.
 */
export async function step(id: string): Promise<boolean> {
  const [row] = await db.select().from(render).where(eq(render.id, id));
  if (!row || !isActive(row.state)) return false;
  try {
    const next = row.state === "queued" ? await submit(row) : row.state === "collecting" ? await collect(row) : await check(row);
    if (row.lostSince) await update(id, { lostSince: null });
    return next;
  } catch (error) {
    return troubled(row, error);
  }
}

async function submit(row: Render) {
  if (row.cancelRequested && !row.submittedAt) return finish(row, "cancelled", null, 0);
  if (!row.submittedAt) await update(row.id, { submittedAt: new Date() });
  // Repeating this with the same id never starts a second render.
  let status: ModalStatus;
  try {
    status = await modal.start({
      id: row.id, scene: row.scene, quality: row.quality, parts: row.partCount ?? undefined, ...(row.bundle ? { bundle: row.bundle, frames: row.totalFrames } : {}),
    });
  } catch (error) {
    if (error instanceof ModalError && error.refused) return finish(row, "failed", error.message, row.submittedAt ? null : 0);
    throw error;
  }
  return save(row, status);
}

async function check(row: Render) {
  return save(row, row.cancelRequested ? await modal.cancel(row.id) : await modal.status(row.id));
}

async function save(row: Render, status: ModalStatus) {
  if (status.id !== row.id) throw new ModalError("Modal answered about a different render.");
  if (status.parts.length) {
    await db.transaction(async (tx) => {
      for (const part of status.parts) {
        const { index, ...values } = part;
        await tx.insert(renderPart).values({ renderId: row.id, ...part }).onConflictDoUpdate({ target: [renderPart.renderId, renderPart.index], set: values });
      }
    });
  }
  const seen = { hardware: status.hardware, frames: Math.min(status.frames, row.totalFrames) };
  if (status.state === "failed" || status.state === "cancelled") {
    await update(row.id, seen);
    return finish({ ...row, ...seen }, status.state, status.state === "failed" ? status.error ?? "The render failed on Modal." : null, status.seconds);
  }
  if (status.state === "done") {
    if (!status.sizeBytes || !status.sha256) throw new ModalError("Modal finished without describing the video.");
    // The cost is final now, even if copying the video fails later. A film stays on Modal, where its sound is added.
    const film = row.videoId !== null;
    await db.transaction(async (tx) => {
      await tx.update(render).set({ ...seen, ...(film ? { state: "done", finishedAt: new Date() } : { state: "collecting" }), sizeBytes: status.sizeBytes, sha256: status.sha256, updatedAt: new Date() }).where(and(eq(render.id, row.id), inArray(render.state, ACTIVE)));
      await settle(tx, row.id, status.hardware, status.seconds);
    });
    return !film;
  }
  await update(row.id, { ...seen, state: status.state === "joining" ? "joining" : "running" });
  return true;
}

async function collect(row: Render) {
  await receive(await modal.video(row.id), videoPath(row.id), row.sizeBytes!, row.sha256!);
  await update(row.id, { state: "done", frames: row.totalFrames, finishedAt: new Date() });
  return false;
}

/** Saves a download under its final name only when its size and checksum are right. */
export async function receive(response: Response, target: string, sizeBytes: number, sha256: string) {
  const partial = target + ".part";
  await mkdir(path.dirname(target), { recursive: true });
  const hash = createHash("sha256");
  let size = 0;
  const measure = new Transform({
    transform(chunk: Buffer, _, done) {
      size += chunk.length;
      hash.update(chunk);
      done(size > sizeBytes ? new ModalError("The file is larger than expected.") : null, chunk);
    },
  });
  try {
    if (!response.body) throw new ModalError("Modal sent an empty file.");
    await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream), measure, createWriteStream(partial));
    if (size !== sizeBytes || hash.digest("hex") !== sha256) throw new ModalError("The file arrived damaged.");
    await rename(partial, target);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
}

/** A failed contact is tried again for 15 minutes. After that we stop waiting, but keep the full reservation because the real cost is unknown. */
async function troubled(row: Render, error: unknown) {
  const message = error instanceof ModalError ? error.message : "Something went wrong in the worker.";
  console.error(`render ${row.id}:`, error instanceof Error ? error.message : "unknown error");
  const since = row.lostSince ?? new Date();
  if (!row.lostSince) await update(row.id, { lostSince: since });
  const hopeless = error instanceof ModalError && error.refused && error.status === 404;
  if (!hopeless && Date.now() - since.getTime() < GIVE_UP_MS) return true;
  if (row.state !== "collecting") await modal.cancel(row.id).catch(() => {});
  return finish(row, "failed", `${message} The render was stopped.`, null);
}

/** `seconds` is null when the real use is unknown. */
async function finish(row: Render, state: "failed" | "cancelled", error: string | null, seconds: number | null) {
  await db.transaction(async (tx) => {
    await tx.update(render).set({ state, error, finishedAt: new Date(), updatedAt: new Date() }).where(and(eq(render.id, row.id), inArray(render.state, ACTIVE)));
    if (seconds !== null) await settle(tx, row.id, row.hardware ?? "T4", seconds);
  });
  return false;
}

const update = (id: string, values: Partial<Render>) => db.update(render).set({ ...values, updatedAt: new Date() }).where(and(eq(render.id, id), inArray(render.state, ACTIVE)));
