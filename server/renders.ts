import path from "node:path";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { ACTIVE } from "../app/render-state.ts";
import tuning from "../modal/tuning.json";
import type { Person } from "./auth.ts";
import { db, type Tx } from "./db/index.ts";
import { cost, render, renderPart, user, workerStatus, type Quality } from "./db/schema.ts";
import { env } from "./env.ts";
import { ModalError, renderReserve, used, type Drawer } from "./modal.ts";
import { OverLimit, reserve, settleCost } from "./spending.ts";

export const DEMO = { scene: "demo", frames: 139, fps: 30, parts: 10 };
export const DEMO_QUALITIES = ["preview", "balanced", "final"] as const satisfies Quality[];

/** Graphics cards draw everything once they are switched on, and only then is final quality offered. */
const drawer = (qualities: Quality[]): Drawer => (qualities.includes("final") ? "T4" : "cpu");

/** `estimate` is what we expect to pay; `reserve` is the most the render can use before its time limits stop it. */
export function price(quality: Quality, hardware: Drawer, frames = DEMO.frames, parts = DEMO.parts) {
  const { load, frame } = tuning.qualities[quality][hardware];
  // No estimate for graphics cards until one has really drawn a film.
  return { estimate: hardware === "cpu" ? used(hardware, frames * frame + parts * load) : null, reserve: renderReserve(quality, hardware, frames, parts) };
}

/** As many containers as may run at once, but none that spends more than a fifth of its time on loading. */
export function partsFor(quality: Quality, hardware: Drawer, frames: number) {
  const { load, frame } = tuning.qualities[quality][hardware];
  return Math.min(tuning.containers[hardware], Math.ceil(frames / Math.ceil((4 * load) / frame)));
}

export const videoPath = (id: string) => path.join(env.STORAGE_DIR, "renders", `${id}.mp4`);

export async function workerHealth() {
  const [row] = await db.select({
    alive: sql<boolean>`${workerStatus.seenAt} > now() - interval '60 seconds'`, qualities: workerStatus.qualities, problem: workerStatus.problem,
  }).from(workerStatus).where(eq(workerStatus.id, "main"));
  return row ?? { alive: false, qualities: [] as Quality[], problem: null };
}

/** Why the demo cannot start now, or null when it can. */
export function blocked(quality: Quality, health: Awaited<ReturnType<typeof workerHealth>>, money: { usedMicros: number; limitMicros: number }, active: boolean) {
  if (!health.alive) return "The background worker is not running.";
  if (health.problem) return health.problem;
  if (!health.qualities.includes(quality)) return NOT_OFFERED(quality);
  if (active) return "Another render is still running.";
  if (money.usedMicros + price(quality, drawer(health.qualities)).reserve > money.limitMicros) return new OverLimit().message;
  return null;
}
const NOT_OFFERED = (quality: Quality) => (quality === "final" ? "Final quality needs a graphics card, which is not switched on at Modal yet." : "Modal does not offer this quality right now.");
export const demoPrice = (quality: Quality, health: Pick<Awaited<ReturnType<typeof workerHealth>>, "qualities">) => price(quality, drawer(health.qualities));

const costKey = (id: string) => `render:${id}`;

/** The demo, started by hand to test the connection. */
export async function createRender(person: Person, quality: Quality): Promise<{ id: string } | { error: string }> {
  if (!person.isAdmin) return { error: "Only an admin can start renders." };
  const health = await workerHealth();
  return db.transaction(async (tx) => {
    // One at a time, so two clicks can never both start one.
    await tx.execute(sql`select pg_advisory_xact_lock(724001)`);
    const active = await tx.select({ id: render.id }).from(render).where(inArray(render.state, ACTIVE)).limit(1);
    const reason = blocked(quality, health, { usedMicros: 0, limitMicros: Infinity }, active.length > 0);
    if (reason) return { error: reason };
    const [row] = await tx.insert(render).values({ scene: DEMO.scene, quality, totalFrames: DEMO.frames, partCount: DEMO.parts, createdBy: person.id }).returning({ id: render.id });
    await reserve(tx, { key: costKey(row!.id), service: "modal", micros: demoPrice(quality, health).reserve, renderId: row!.id });
    return row!;
  }).catch((error) => { if (error instanceof OverLimit) return { error: error.message }; throw error; });
}

/** The whole film of a video. The caller chose and saved the id, so asking again changes nothing. Throws OverLimit. */
export async function createEpisodeRender(film: { id: string; videoId: string; bundle: string; frames: number; quality: Quality; by: string | null }): Promise<{ id: string } | { error: string }> {
  const { id, videoId, bundle, frames, quality, by } = film, health = await workerHealth();
  // Nothing is offered while Modal cannot be reached. That passes, so it is not an answer about this quality.
  if (health.problem) throw new ModalError(health.problem);
  if (!health.qualities.includes(quality)) return { error: `${NOT_OFFERED(quality)} Choose another quality in Settings, then press Continue.` };
  const hardware = drawer(health.qualities), parts = partsFor(quality, hardware, frames);
  return db.transaction(async (tx) => {
    const made = await tx.insert(render).values({ id, scene: "episode", videoId, bundle, partCount: parts, quality, totalFrames: frames, createdBy: by }).onConflictDoNothing().returning({ id: render.id });
    if (made.length) await reserve(tx, { key: costKey(id), service: "modal", micros: price(quality, hardware, frames, parts).reserve, videoId, renderId: id });
    return { id };
  });
}

export async function requestCancel(person: Person, id: string) {
  if (!person.isAdmin) return false;
  const rows = await db.update(render).set({ cancelRequested: true, updatedAt: new Date() })
    .where(and(eq(render.id, id), inArray(render.state, ["queued", "running", "joining"]))).returning({ id: render.id });
  return rows.length > 0;
}

const columns = { render, cost: { reservedMicros: cost.reservedMicros, actualMicros: cost.actualMicros }, by: user.name };

/** Demo renders only: a film belongs to the page of its video. */
export const listRenders = () => db.select(columns).from(render).leftJoin(cost, eq(cost.renderId, render.id)).leftJoin(user, eq(user.id, render.createdBy))
  .where(eq(render.scene, DEMO.scene)).orderBy(desc(render.createdAt)).limit(50);

export async function getRender(id: string) {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return null;
  const [row] = await db.select(columns).from(render).leftJoin(cost, eq(cost.renderId, render.id)).leftJoin(user, eq(user.id, render.createdBy)).where(and(eq(render.id, id), eq(render.scene, DEMO.scene)));
  if (!row) return null;
  return { ...row, parts: await db.select().from(renderPart).where(eq(renderPart.renderId, id)).orderBy(asc(renderPart.index)) };
}

/** Records what a finished, failed or cancelled render really used. */
export const settle = (tx: Tx, id: string, hardware: string, seconds: number) => settleCost(costKey(id), used(hardware, seconds), tx);
