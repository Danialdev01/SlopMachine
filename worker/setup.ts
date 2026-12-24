import type { PgBoss } from "pg-boss";
import { getConnection, reportConnection, type Secrets } from "../server/connections.ts";
import { SETUP_QUEUE, wakeSetup, type SetupKind } from "../server/queue.ts";
import { open } from "../server/secrets.ts";
import { noteModal } from "../server/setup.ts";
import { deployModal, probeModal } from "./modal-setup.ts";

type Job = { kind: SetupKind };
const STEPS = { "modal-deploy": { run: deployModal, working: "Installing the renderer" }, "modal-probe": { run: probeModal, working: "Testing graphics cards" } };

/** Runs one installation or test at a time. Call it once when the worker starts. */
export async function startSetup(boss: PgBoss) {
  // There is one worker, so a job that is still marked as running belongs to one that stopped.
  const left = await boss.findJobs<Job>(SETUP_QUEUE);
  const waiting = new Set(left.filter((j) => j.state === "created" || j.state === "retry").map((j) => j.data.kind));
  const cut = new Set(left.filter((j) => j.state === "active").map((j) => j.data.kind));
  await boss.deleteAllJobs(SETUP_QUEUE);
  // Installing again is safe and free. A test uses paid machines, so an admin decides whether to repeat it.
  if (cut.has("modal-deploy")) waiting.add("modal-deploy");
  const row = await getConnection("modal");
  if (row?.info.working && !waiting.size) {
    if (!row.info.build && row.state === "checking") await reportConnection("modal", row.version, { state: "problem", problem: "The installation was interrupted. Start it again." });
    await noteModal(row.version, { working: "", ...(cut.has("modal-probe") ? { gpuResult: "The test was interrupted. Start it again." } : {}) });
  }
  for (const kind of ["modal-deploy", "modal-probe"] as const) if (waiting.has(kind)) await wakeSetup(kind);
  await boss.work<Job>(SETUP_QUEUE, { pollingIntervalSeconds: 2, batchSize: 1 }, async ([job]) => { if (job) await runSetup(job.data.kind); });
}

export async function runSetup(kind: SetupKind, { run, working } = STEPS[kind]) {
  const row = await getConnection("modal");
  if (!row?.secret) return;
  const { version } = row;
  await noteModal(version, { working });
  let problem: string | null = null;
  try { await run(version); }
  catch (error) {
    problem = hide(error instanceof Error ? error.message : "Something went wrong.", row.secret);
    console.error(`${kind}:`, problem);
  }
  // These change nothing when the tokens were replaced meanwhile: the new ones have their own job.
  if (kind === "modal-deploy") {
    if (!problem && (await getConnection("modal"))?.state === "checking") problem = "The installation ended without a result. Start it again.";
    if (problem) await reportConnection("modal", version, { state: "problem", problem });
  }
  await noteModal(version, { working: "", ...(kind === "modal-probe" && problem ? { gpuResult: problem } : {}) });
}

/** Command output can repeat a token, so every stored value is cut out before anything is shown or logged. */
function hide(message: string, sealed: string) {
  let values: string[] = [];
  try { values = Object.values(open<Secrets["modal"]>("modal", sealed)); } catch { /* The message says that the keys cannot be read. */ }
  for (const value of values) message = message.replaceAll(value, "…");
  return message.slice(0, 500);
}
