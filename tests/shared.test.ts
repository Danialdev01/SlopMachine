import { eq, sql } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";
import { getConnection, getSettings, removeConnection, reportConnection, saveSettings, secretFor, storeConnection } from "../server/connections.ts";
import { db } from "../server/db/index.ts";
import { connection, cost } from "../server/db/schema.ts";
import { open, seal } from "../server/secrets.ts";
import { OverLimit, reserve, settleCost, spending } from "../server/spending.ts";

beforeEach(() => db.execute(sql`truncate connection, setting, cost cascade`));

test("a sealed value opens only under its own name and only unchanged", () => {
  const sealed = seal("modal", { a: "secret-value" });
  expect(sealed).not.toContain("secret-value");
  expect(seal("modal", { a: "secret-value" })).not.toBe(sealed);
  expect(open("modal", sealed)).toEqual({ a: "secret-value" });
  expect(() => open("elevenlabs", sealed)).toThrow("connect the service again");
  const parts = sealed.split(".");
  parts[3] = (parts[3]![0] === "A" ? "B" : "A") + parts[3]!.slice(1);
  expect(() => open("modal", parts.join("."))).toThrow("connect the service again");
  expect(() => open("modal", "nonsense")).toThrow("connect the service again");
});

test("a stored key is sealed, and a late check of an old key changes nothing", async () => {
  const first = await storeConnection("elevenlabs", { apiKey: "sk_first" }, { hint: "irst" }, null as never);
  const second = await storeConnection("elevenlabs", { apiKey: "sk_second" }, { hint: "cond" }, null as never);
  const [raw] = await db.select().from(connection).where(eq(connection.id, "elevenlabs"));
  expect(JSON.stringify(raw)).not.toContain("sk_");
  await reportConnection("elevenlabs", first.version, { state: "problem", problem: "old key refused" });
  expect((await getConnection("elevenlabs"))!.state).toBe("checking");
  await reportConnection("elevenlabs", second.version, { state: "ok", info: { plan: "creator" } });
  expect(await getConnection("elevenlabs")).toMatchObject({ state: "ok", problem: null, info: { hint: "cond", plan: "creator" } });
  expect(await secretFor("elevenlabs")).toEqual({ apiKey: "sk_second" });
  await removeConnection("elevenlabs");
  expect(await secretFor("elevenlabs")).toBeNull();
  await reportConnection("elevenlabs", second.version, { state: "ok" });
  expect((await getConnection("elevenlabs"))!.state).toBe("off");
});

test("settings keep their defaults and merge changes", async () => {
  expect(await getSettings()).toMatchObject({ monthlyLimitUsd: 100, stillsApproval: true, useOpenaiKey: false });
  await saveSettings({ monthlyLimitUsd: 5 });
  await saveSettings({ stillsApproval: false });
  expect(await getSettings()).toMatchObject({ monthlyLimitUsd: 5, stillsApproval: false });
});

const pay = (key: string, micros: number) => db.transaction((tx) => reserve(tx, { key, service: "modal", micros }));

test("parallel requests can never pass the monthly limit together", async () => {
  await saveSettings({ monthlyLimitUsd: 1 });
  const results = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => pay(`p${i}`, 300_000)));
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
  for (const r of results) if (r.status === "rejected") expect(r.reason).toBeInstanceOf(OverLimit);
  expect((await spending()).usedMicros).toBe(900_000);
});

test("a repeated key counts once, real costs replace reservations, and last month does not count", async () => {
  await saveSettings({ monthlyLimitUsd: 1 });
  await pay("same", 900_000);
  await pay("same", 900_000);
  expect((await spending()).usedMicros).toBe(900_000);
  await settleCost("same", 100_000);
  await pay("next", 800_000);
  await expect(pay("more", 200_000)).rejects.toBeInstanceOf(OverLimit);
  await db.update(cost).set({ createdAt: sql`now() - interval '32 days'` });
  await pay("more", 200_000);
  expect((await spending()).usedMicros).toBe(200_000);
});
