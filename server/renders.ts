import path from "node:path";
import { and, asc, desc, eq, inArray, sql, sum } from "drizzle-orm";
import { ACTIVE } from "../app/render-state.ts";
import type { Person } from "./auth.ts";
import { db, type Tx } from "./db/index.ts";
import { cost, render, renderPart, user, workerStatus, type Quality } from "./db/schema.ts";
import { env } from "./env.ts";

/** Listed Modal prices for one container: 8 processor cores and 16 GB, in millionths of a dollar per second (checked 2026-12-22). */
const RATE = { cpu: 141, T4: 291 } as const;
const PART_LIMIT_SECONDS = 900, JOIN_LIMIT_SECONDS = 300;

/** `estimate` is what we expect to pay; `reserve` is the most the render can use before its time limits stop it. */
export const PRICE: Record<Quality, { hardware: keyof typeof RATE; estimate: number | null; reserve: number }> = {
  // Expected: 139 frames at about 22 s, plus 50 s of loading in each of 10 parts.
  preview: { hardware: "cpu", estimate: 3_600 * RATE.cpu, reserve: (10 * PART_LIMIT_SECONDS + JOIN_LIMIT_SECONDS) * RATE.cpu },
  // No estimate until a graphics card on Modal has really drawn a frame.
  final: { hardware: "T4", estimate: null, reserve: (4 * PART_LIMIT_SECONDS + JOIN_LIMIT_SECONDS) * RATE.T4 },
};
export const DEMO = { scene: "demo", frames: 139, fps: 30 };

export const videoPath = (id: string) => path.join(env.STORAGE_DIR, "renders", `${id}.mp4`);

/** Everything counted against the limit: real cost where known, otherwise the full reservation. */
async function committed(tx: Tx | typeof db) {
  const [row] = await tx.select({ total: sum(sql`coalesce(${cost.actualMicros}, ${cost.reservedMicros})`).mapWith(Number) }).from(cost);
  return row?.total ?? 0;
}

export async function spending() {
  return { usedMicros: await committed(db), limitMicros: Math.round(env.SPEND_LIMIT_USD * 1e6) };
}

export async function workerHealth() {
  const [row] = await db.select({
    alive: sql<boolean>`${workerStatus.seenAt} > now() - interval '60 seconds'`, qualities: workerStatus.qualities, problem: workerStatus.problem,
  }).from(workerStatus).where(eq(workerStatus.id, "main"));
  return row ?? { alive: false, qualities: [] as Quality[], problem: null };
}

/** Why a render cannot start now, or null when it can. */
export function blocked(quality: Quality, health: Awaited<ReturnType<typeof workerHealth>>, money: { usedMicros: number; limitMicros: number }, active: boolean) {
  if (!health.alive) return "The background worker is not running.";
  if (health.problem) return health.problem;
  if (!health.qualities.includes(quality)) return quality === "final" ? "Final quality needs a graphics card, which is not switched on at Modal yet." : "Modal does not offer this quality right now.";
  if (active) return "Another render is still running.";
  if (money.usedMicros + PRICE[quality].reserve > money.limitMicros) return "This could go over the spending limit.";
  return null;
}

export async function createRender(person: Person, quality: Quality): Promise<{ id: string } | { error: string }> {
  if (!person.isAdmin) return { error: "Only an admin can start renders." };
  const health = await workerHealth();
  return db.transaction(async (tx) => {
    // One at a time, so two clicks can never both pass the spending check.
    await tx.execute(sql`select pg_advisory_xact_lock(724001)`);
    const active = await tx.select({ id: render.id }).from(render).where(inArray(render.state, ACTIVE)).limit(1);
    const reason = blocked(quality, health, { usedMicros: await committed(tx), limitMicros: Math.round(env.SPEND_LIMIT_USD * 1e6) }, active.length > 0);
    if (reason) return { error: reason };
    const [row] = await tx.insert(render).values({ scene: DEMO.scene, quality, totalFrames: DEMO.frames, createdBy: person.id }).returning({ id: render.id });
    await tx.insert(cost).values({ renderId: row!.id, service: "modal", reservedMicros: PRICE[quality].reserve });
    return row!;
  });
}

export async function requestCancel(person: Person, id: string) {
  if (!person.isAdmin) return false;
  const rows = await db.update(render).set({ cancelRequested: true, updatedAt: new Date() })
    .where(and(eq(render.id, id), inArray(render.state, ["queued", "running", "joining"]))).returning({ id: render.id });
  return rows.length > 0;
}

const columns = { render, cost: { reservedMicros: cost.reservedMicros, actualMicros: cost.actualMicros }, by: user.name };

export const listRenders = () => db.select(columns).from(render).leftJoin(cost, eq(cost.renderId, render.id)).leftJoin(user, eq(user.id, render.createdBy))
  .orderBy(desc(render.createdAt)).limit(50);

export async function getRender(id: string) {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return null;
  const [row] = await db.select(columns).from(render).leftJoin(cost, eq(cost.renderId, render.id)).leftJoin(user, eq(user.id, render.createdBy)).where(eq(render.id, id));
  if (!row) return null;
  return { ...row, parts: await db.select().from(renderPart).where(eq(renderPart.renderId, id)).orderBy(asc(renderPart.index)) };
}

/** Records what a finished, failed or cancelled render really used. */
export const settle = (tx: Tx, id: string, quality: Quality, seconds: number) => tx.update(cost)
  .set({ actualMicros: Math.ceil(seconds * RATE[PRICE[quality].hardware]), settledAt: new Date() }).where(eq(cost.renderId, id));
