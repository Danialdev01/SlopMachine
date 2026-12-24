import { desc, eq, sql } from "drizzle-orm";
import { getSettings } from "./connections.ts";
import { db, type Tx } from "./db/index.ts";
import { cost, video } from "./db/schema.ts";

/** This month's real costs where known, otherwise the full reservations. Months follow UTC. */
async function used(tx: Tx | typeof db) {
  const [row] = await tx.select({ total: sql`coalesce(sum(coalesce(${cost.actualMicros}, ${cost.reservedMicros})), 0)`.mapWith(Number) }).from(cost)
    .where(sql`${cost.createdAt} >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'`);
  return row!.total;
}

export async function spending() {
  return { usedMicros: await used(db), limitMicros: Math.round((await getSettings()).monthlyLimitUsd * 1e6) };
}

export class OverLimit extends Error {
  constructor() { super("This could go over the monthly spending limit. Raise it in Settings to go on."); }
}

/** Call before every paid request, with a key that names that request. Repeating a key is free and safe. Throws OverLimit. */
export async function reserve(tx: Tx, entry: { key: string; service: "modal" | "elevenlabs" | "openai"; micros: number; videoId?: string | null; renderId?: string }) {
  // One at a time, so two requests can never both pass the check.
  await tx.execute(sql`select pg_advisory_xact_lock(724001)`);
  const [known] = await tx.select({ id: cost.id }).from(cost).where(eq(cost.key, entry.key));
  if (known) return;
  const limit = Math.round((await getSettings(tx)).monthlyLimitUsd * 1e6);
  if ((await used(tx)) + entry.micros > limit) throw new OverLimit();
  await tx.insert(cost).values({ key: entry.key, service: entry.service, reservedMicros: Math.ceil(entry.micros), videoId: entry.videoId ?? null, renderId: entry.renderId ?? null });
}

export const settleCost = (key: string, micros: number, tx: Tx | typeof db = db) =>
  tx.update(cost).set({ actualMicros: Math.ceil(micros), settledAt: new Date() }).where(eq(cost.key, key));

/** This month's use by service and by video, dearest first. `open` is the part that is still a reservation. */
export async function spendingBreakdown() {
  const month = sql`${cost.createdAt} >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'`;
  const micros = sql`coalesce(sum(coalesce(${cost.actualMicros}, ${cost.reservedMicros})), 0)`.mapWith(Number);
  const open = sql`coalesce(sum(${cost.reservedMicros}) filter (where ${cost.actualMicros} is null), 0)`.mapWith(Number);
  const [services, videos] = await Promise.all([
    db.select({ service: cost.service, micros, open }).from(cost).where(month).groupBy(cost.service).orderBy(desc(micros)),
    db.select({ id: cost.videoId, title: sql<string | null>`coalesce(${video.title}, ${video.topic})`, micros }).from(cost).leftJoin(video, eq(video.id, cost.videoId))
      .where(month).groupBy(cost.videoId, video.title, video.topic).orderBy(desc(micros)).limit(50),
  ]);
  return { services, videos };
}
