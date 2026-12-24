import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { getConnection, reportConnection, saveSettings, storeConnection } from "../server/connections.ts";
import { db } from "../server/db/index.ts";
import { cost } from "../server/db/schema.ts";
import { deployModal, probeModal, renewRenderer } from "../worker/modal-setup.ts";
import { runSetup } from "../worker/setup.ts";
import { MODAL_PORT } from "./env.ts";
import { FakeModal } from "./fake-modal.ts";

const wakeSetup = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../server/queue.ts", () => ({ wake: async () => {}, wakeVideo: async () => {}, wakeSetup }));

const fake = new FakeModal(), folder = mkdtempSync("/tmp/slopmachine-python-"), log = path.join(folder, "log"), url = `http://127.0.0.1:${MODAL_PORT}`;
const TOKENS = { tokenId: "ak-test", tokenSecret: "as-topsecret", proxyId: "wk-test", proxySecret: "ws-test" };

/** Stands in for Python: notes how it was called and leaves the wanted result. */
function python(answers: Record<string, unknown>) {
  const file = path.join(folder, "python");
  writeFileSync(file, `#!${process.execPath}
const fs = require("node:fs"), [tool, ...rest] = process.argv.slice(2), answer = ${JSON.stringify(answers)}[tool + (rest[0] === "--build" ? " --build" : "")];
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ tool, rest: rest.slice(0, -1), env: process.env }) + "\\n");
if (answer) fs.writeFileSync(rest.at(-1), JSON.stringify(answer));
`);
  chmodSync(file, 0o755);
  process.env.MODAL_PYTHON = file;
}
const calls = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line) as { tool: string; rest: string[]; env: Record<string, string> }) : []);
const modalRow = async () => (await getConnection("modal"))!;
const connect = async (info = {}) => (await storeConnection("modal", TOKENS, info, null as never)).version;

beforeAll(() => fake.listen(MODAL_PORT));
afterAll(async () => { await fake.close(); rmSync(folder, { recursive: true, force: true }); });
beforeEach(async () => {
  await db.execute(sql`truncate connection, setting, cost cascade`);
  fake.reset(); wakeSetup.mockClear(); rmSync(log, { force: true });
  process.env.WORKER_CHECK_SECONDS = "0";
  vi.spyOn(console, "error").mockImplementation(() => {});
});

test("installing stores the address and proves that the renderer answers", async () => {
  python({ "modal/deploy.py": { ok: true, build: "fake", url } });
  const version = await connect();
  await runSetup("modal-deploy");
  expect(await modalRow()).toMatchObject({ version, state: "ok", problem: null, info: { url, build: "fake", containers: 100, working: "" } });
  const { env } = calls()[0]!;
  expect(env).toMatchObject({ MODAL_TOKEN_ID: "ak-test", MODAL_TOKEN_SECRET: "as-topsecret", GPU_ENABLED: "0" });
  // The tool gets nothing else that is secret.
  for (const name of ["DATABASE_URL", "ENCRYPTION_KEY", "AUTH_SECRET", "CODEX_SERVICE_TOKEN"]) expect(env).not.toHaveProperty(name);
  expect(existsSync(env.HOME!)).toBe(false);
});

test.each([
  [{ ok: false, kind: "token", error: "AuthError: as-topsecret" }, "does not accept the API token"],
  [{ ok: false, kind: "budget", error: "x" }, "spending limit for this workspace"],
  [{ ok: false, kind: "build", error: "ImageError with as-topsecret inside" }, "ImageError with … inside"],
  [null, "stopped without a result"],
  [{ ok: true, build: "newer", url: `http://127.0.0.1:${MODAL_PORT}` }, "old version"],
])("a failed installation says why: %o", async (answer, text) => {
  python({ "modal/deploy.py": answer });
  await connect();
  await runSetup("modal-deploy");
  const row = await modalRow();
  expect(row).toMatchObject({ state: "problem", problem: expect.stringContaining(text) });
  expect(JSON.stringify(row)).not.toContain("topsecret");
});

test("a wrong proxy token and a missing Python are named", async () => {
  python({ "modal/deploy.py": { ok: true, build: "fake", url } });
  await storeConnection("modal", { ...TOKENS, proxySecret: "ws-wrong" }, {}, null as never);
  await runSetup("modal-deploy");
  expect((await modalRow()).problem).toContain("refused the proxy token");
  process.env.MODAL_PYTHON = "/nonexistent/python";
  await runSetup("modal-deploy");
  expect((await modalRow()).problem).toContain("Set MODAL_PYTHON");
});

test("replaced tokens are left alone", async () => {
  python({ "modal/deploy.py": { ok: true, build: "fake", url } });
  const old = await connect();
  await connect();
  await deployModal(old); await probeModal(old);
  expect(calls()).toEqual([]);
});

test("a passed graphics test is paid, remembered and switches the renderer over; a failed one is only remembered", async () => {
  python({ "modal/probe.py": { ok: true, gpu: false, result: "No cards.", seconds: 100, report: null }, "modal/deploy.py": { ok: true, build: "fake", url } });
  const version = await connect({ url, build: "fake" });
  await reportConnection("modal", version, { state: "ok" });
  await runSetup("modal-probe");
  expect(calls().map((c) => c.tool)).toEqual(["modal/probe.py"]);
  expect(await modalRow()).toMatchObject({ state: "ok", info: { gpu: false, gpuResult: "No cards.", working: "" } });
  expect(await db.select().from(cost)).toMatchObject([{ service: "modal", actualMicros: 29_100 }]);

  python({ "modal/probe.py": { ok: true, gpu: true, result: "Cards draw.", seconds: 100, report: {} }, "modal/deploy.py": { ok: true, build: "fake", url } });
  await runSetup("modal-probe");
  expect(calls().slice(1).map((c) => [c.tool, c.env.GPU_ENABLED])).toEqual([["modal/probe.py", "0"], ["modal/deploy.py", "1"]]);
  expect((await modalRow()).info).toMatchObject({ gpu: true, gpuResult: "Cards draw." });
});

test("a graphics test respects the limit, and an unknown outcome stays counted", async () => {
  python({});
  await connect({ build: "fake" });
  await saveSettings({ monthlyLimitUsd: 0 });
  await runSetup("modal-probe");
  expect([calls().length, (await modalRow()).info.gpuResult]).toEqual([0, expect.stringContaining("spending limit")]);
  await saveSettings({ monthlyLimitUsd: 10 });
  await runSetup("modal-probe");
  expect(await db.select().from(cost)).toMatchObject([{ actualMicros: null }]);
});

test("after an update of the app the renderer is installed again, once", async () => {
  python({ "modal/deploy.py --build": { ok: true, build: "fake" } });
  await reportConnection("pack", (await storeConnection("pack", null, {}, null as never)).version, { state: "ok" });
  const version = await connect({ url, build: "fake" });
  await renewRenderer();
  expect(calls()).toEqual([]);
  await reportConnection("modal", version, { state: "ok" });
  await renewRenderer();
  expect(wakeSetup).not.toHaveBeenCalled();
  expect(calls()[0]!.env).not.toHaveProperty("MODAL_TOKEN_ID");
  python({ "modal/deploy.py --build": { ok: true, build: "other" } });
  await renewRenderer();
  expect(wakeSetup).toHaveBeenCalledExactlyOnceWith("modal-deploy");
});
