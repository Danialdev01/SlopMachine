import { eq, sql } from "drizzle-orm";
import { db, type Tx } from "./db/index.ts";
import { connection, setting } from "./db/schema.ts";
import { open, seal } from "./secrets.ts";
import { DEFAULT_SETTINGS, type ConnectionInfo, type ServiceId, type Settings } from "./types.ts";

/** What each service stores. `url` is filled in by the worker after it has installed the renderer. */
export type Secrets = {
  modal: { tokenId: string; tokenSecret: string; proxyId: string; proxySecret: string };
  elevenlabs: { apiKey: string };
  openai: { apiKey: string };
  pack: never;
};

export async function getConnection(id: ServiceId) {
  const [row] = await db.select().from(connection).where(eq(connection.id, id));
  return row ?? null;
}

/** The stored key, or null when the service is not connected. Never log or return this to a page. */
export async function secretFor<K extends ServiceId>(id: K): Promise<Secrets[K] | null> {
  const row = await getConnection(id);
  return row?.secret ? open<Secrets[K]>(id, row.secret) : null;
}

export async function storeConnection<K extends ServiceId>(id: K, secret: Secrets[K] | null, info: ConnectionInfo, by: string) {
  const values = { secret: secret && seal(id, secret), state: "checking" as const, problem: null, info, updatedBy: by, checkedAt: null, updatedAt: new Date() };
  const [row] = await db.insert(connection).values({ id, ...values, version: 1 })
    .onConflictDoUpdate({ target: connection.id, set: { ...values, version: sql`${connection.version} + 1` } }).returning();
  return row!;
}

/** Saves the result of a check, unless the key was replaced while the check ran. `info` is merged. */
export async function reportConnection(id: ServiceId, version: number, result: { state: "checking" | "ok" | "problem"; problem?: string | null; info?: ConnectionInfo }) {
  await db.update(connection).set({
    state: result.state, problem: result.problem ?? null, checkedAt: new Date(),
    ...(result.info ? { info: sql`${connection.info} || ${JSON.stringify(result.info)}::jsonb` } : {}),
  }).where(sql`${connection.id} = ${id} and ${connection.version} = ${version}`);
}

export async function removeConnection(id: ServiceId) {
  await db.update(connection).set({ secret: null, state: "off", problem: null, info: {}, version: sql`${connection.version} + 1`, updatedAt: new Date() }).where(eq(connection.id, id));
}

/** Inside a transaction, pass it: a second connection from the same pool could wait forever. */
export async function getSettings(tx: Tx | typeof db = db): Promise<Settings> {
  const [row] = await tx.select().from(setting).where(eq(setting.id, "main"));
  return { ...DEFAULT_SETTINGS, ...row?.value };
}

export async function saveSettings(change: Partial<Settings>) {
  const patch = JSON.stringify(change);
  await db.insert(setting).values({ id: "main", value: change })
    .onConflictDoUpdate({ target: setting.id, set: { value: sql`${setting.value} || ${patch}::jsonb`, updatedAt: new Date() } });
}
