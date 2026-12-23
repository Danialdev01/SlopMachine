import { PgBoss } from "pg-boss";
import { env } from "./env.ts";

export const QUEUE = "render-step", VIDEO_QUEUE = "video-step", SETUP_QUEUE = "setup";
export type SetupKind = "modal-deploy" | "modal-probe";
/** The longest one job may run, in seconds. Installing the renderer builds its images on Modal, which can be slow. */
const LIMIT = { [QUEUE]: 900, [VIDEO_QUEUE]: 1800, [SETUP_QUEUE]: 5400 };
let started: Promise<PgBoss> | undefined;

/** The web app only adds jobs. The worker creates the tables and does the upkeep. */
export function queue({ worker = false } = {}) {
  return (started ??= (async () => {
    const boss = new PgBoss({ connectionString: env.DATABASE_URL, max: worker ? 4 : 2, migrate: worker, supervise: worker, schedule: worker });
    boss.on("error", (error) => console.error("queue:", error instanceof Error ? error.message : "unknown error"));
    await boss.start();
    // "stately" allows one waiting and one running job per key, so steps of one render or video never overlap.
    if (worker) {
      for (const [name, expireInSeconds] of Object.entries(LIMIT)) {
        if (!(await boss.getQueue(name))) await boss.createQueue(name, { policy: "stately", retryLimit: 0, expireInSeconds });
      }
    }
    return boss;
  })().catch((error) => { started = undefined; throw error; }));
}

export async function wake(id: string, seconds = 0) {
  await (await queue()).send(QUEUE, { id }, { singletonKey: id, startAfter: seconds });
}

export async function wakeVideo(id: string, seconds = 0) {
  await (await queue()).send(VIDEO_QUEUE, { id }, { singletonKey: id, startAfter: seconds });
}

/** Asks the worker to install or test the renderer. Asking twice adds one job. */
export async function wakeSetup(kind: SetupKind) {
  await (await queue()).send(SETUP_QUEUE, { kind }, { singletonKey: kind });
}
