import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import tuning from "../modal/tuning.json";
import { getConnection, reportConnection, type Secrets } from "../server/connections.ts";
import { db } from "../server/db/index.ts";
import { modal, ModalError } from "../server/modal.ts";
import { open } from "../server/secrets.ts";
import { noteModal, PACK_WORKSPACE, packReady, requestSetup } from "../server/setup.ts";
import { reserve, settleCost } from "../server/spending.ts";

/* Installs and tests the renderer by running the Python tools in modal/ with the stored token. Errors are written for people. */

const failed = z.object({ ok: z.literal(false), kind: z.string(), error: z.string() });
const built = z.object({ ok: z.literal(true), build: z.string() }), deployed = built.extend({ url: z.url() });
const probed = z.object({ ok: z.literal(true), gpu: z.boolean(), result: z.string(), seconds: z.number().min(0) });

const WHY: Record<string, string> = {
  token: "Modal does not accept the API token. Create a new one and store it here.",
  budget: "Modal's spending limit for this workspace is reached. Raise it at Modal, then try again.",
  network: "Modal could not be reached. Try again in a few minutes.",
};

/** Runs one of the tools and reads the result file it leaves. Only the token of this connection is passed on. */
async function python<T>(words: string[], schema: z.ZodType<T>, minutes: number, token: Partial<Secrets["modal"]>, gpu: boolean): Promise<T> {
  const folder = await mkdtemp(path.join(tmpdir(), "slopmachine-setup-")), result = path.join(folder, "result.json");
  try {
    const child = spawn(process.env.MODAL_PYTHON || "python3", [...words, result], {
      stdio: "ignore",
      env: {
        PATH: process.env.PATH, LANG: "C.UTF-8", HOME: folder, PYTHONDONTWRITEBYTECODE: "1", SZ_WORKSPACE: PACK_WORKSPACE, GPU_ENABLED: gpu ? "1" : "0",
        ...(token.tokenId ? { MODAL_TOKEN_ID: token.tokenId, MODAL_TOKEN_SECRET: token.tokenSecret } : {}),
      },
    });
    const kill = () => void child.kill("SIGKILL"), timer = setTimeout(kill, minutes * 60_000);
    process.once("exit", kill);
    const ran = await new Promise<boolean>((ok) => { child.once("error", () => ok(false)); child.once("close", () => ok(true)); });
    clearTimeout(timer);
    process.off("exit", kill);
    if (!ran) throw new Error("Python is not available to the background worker. Set MODAL_PYTHON.");
    const answer: unknown = JSON.parse(await readFile(result, "utf8").catch(() => "null"));
    const problem = failed.safeParse(answer);
    if (problem.success) throw new Error(WHY[problem.data.kind] ?? `Modal could not finish this. ${problem.data.error}`);
    const parsed = schema.safeParse(answer);
    if (!parsed.success) throw new Error("The installation tool stopped without a result. Check that the background worker has Modal's Python package.");
    return parsed.data;
  } finally { await rm(folder, { recursive: true, force: true }); }
}

/** The connection, unless its tokens were replaced after this job was asked for. */
async function current(version: number) {
  const row = await getConnection("modal");
  return row?.secret && row.version === version ? { info: row.info, secret: open<Secrets["modal"]>("modal", row.secret) } : null;
}

/** Puts the renderer on Modal, then asks it a question through its web address, which also tests the proxy token. */
export async function deployModal(version: number): Promise<void> {
  const at = await current(version);
  if (!at) return;
  const { build, url } = await python(["modal/deploy.py"], deployed, 80, at.secret, at.info.gpu === true);
  await noteModal(version, { url, workspace: new URL(url).hostname.split("--")[0] });
  for (let tries = 1; ; tries++) {
    try {
      const health = await modal.health();
      // For a moment after an installation the old version may still answer.
      if (health.build !== build) throw new ModalError("Modal still runs the old version of the renderer. Install it again in a few minutes.");
      await reportConnection("modal", version, { state: "ok", info: { build, containers: health.containers } });
      return;
    } catch (error) {
      if (error instanceof ModalError && (error.status === 401 || error.status === 403)) throw new Error("The renderer is installed, but Modal refused the proxy token. Create a new proxy token and store it here.");
      if (tries >= 8 || !(await current(version))) throw error;
      await sleep(tries * Number(process.env.WORKER_CHECK_SECONDS ?? 5) * 1000);
    }
  }
}

/** One short paid test. When its answer changes what the renderer should use, the renderer is installed again. */
export async function probeModal(version: number): Promise<void> {
  const at = await current(version);
  if (!at) return;
  const { seconds, startup } = tuning.probe, rate = tuning.microsPerSecond.T4, key = `modal-probe:${randomUUID()}`;
  await db.transaction((tx) => reserve(tx, { key, service: "modal", micros: (seconds + startup + 60) * rate }));
  // When this fails, nobody knows what was used, so the reservation stays counted.
  const probe = await python(["modal/probe.py"], probed, 40, at.secret, false);
  await settleCost(key, probe.seconds * rate);
  await noteModal(version, { gpu: probe.gpu, gpuResult: probe.result, gpuCheckedAt: new Date().toISOString() });
  if (probe.gpu !== (at.info.gpu === true)) await deployModal(version);
}

/** After an update of this app the renderer on Modal may be older than the code that talks to it. */
export async function renewRenderer() {
  const row = await getConnection("modal");
  if (row?.state !== "ok" || !row.info.build || !(await packReady())) return;
  const { build } = await python(["modal/deploy.py", "--build"], built, 2, {}, row.info.gpu === true);
  if (build !== row.info.build) await requestSetup("modal-deploy");
}
