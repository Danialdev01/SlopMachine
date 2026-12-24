import { z } from "zod";
import tuning from "../modal/tuning.json";
import { getConnection, type Secrets } from "./connections.ts";
import type { Quality } from "./db/schema.ts";
import { open } from "./secrets.ts";

const status = z.object({
  id: z.uuid(),
  state: z.enum(["queued", "running", "joining", "done", "failed", "cancelled"]),
  hardware: z.string(),
  frames: z.number().int().min(0),
  totalFrames: z.number().int().positive(),
  seconds: z.number().min(0),
  error: z.string().nullable(),
  sizeBytes: z.number().int().positive().nullable(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
  parts: z.array(z.object({
    index: z.number().int().min(0), state: z.string(), frames: z.number().int().min(0),
    total: z.number().int().min(0), seconds: z.number().min(0),
  })).max(100),
});
export type ModalStatus = z.infer<typeof status>;

const health = z.object({ build: z.string(), gpu: z.boolean(), containers: z.number().int(), qualities: z.array(z.enum(["preview", "balanced", "final"])) });

const jobStatus = z.object({
  id: z.uuid(),
  kind: z.enum(["stills", "voice", "mix", "finish"]),
  state: z.enum(["queued", "running", "done", "failed", "cancelled"]),
  seconds: z.number().min(0),
  hardware: z.string(),
  error: z.string().nullable(),
  result: z.record(z.string(), z.unknown()).nullable(),
  files: z.array(z.object({ name: z.string().regex(/^[\w-]+\.\w+$/), sizeBytes: z.number().int().positive(), sha256: z.string().regex(/^[0-9a-f]{64}$/) })),
});
export type JobStatus = z.infer<typeof jobStatus>;
export type JobKind = JobStatus["kind"];
export type RenderRequest = { id: string; scene: string; quality: Quality; bundle?: string; frames?: number; parts?: number };

/** `refused` means Modal answered and did not start or change anything, so trying again will not help. */
export class ModalError extends Error {
  constructor(message: string, readonly status = 0) { super(message); }
  get refused() { return this.status >= 400 && this.status < 500 && this.status !== 408 && this.status !== 429; }
}

/** Where the renderer is and how to be let in, or null when Modal is not connected or the renderer is not installed. */
async function access() {
  const row = await getConnection("modal");
  if (!row?.secret || !row.info.url) return null;
  const { proxyId, proxySecret } = open<Secrets["modal"]>("modal", row.secret);
  return { url: row.info.url.replace(/\/$/, ""), headers: { "Modal-Key": proxyId, "Modal-Secret": proxySecret } };
}
export const modalReady = async () => (await access()) !== null;

async function call(method: string, path: string, body?: unknown, timeout = 60_000) {
  const at = await access();
  if (!at) throw new ModalError("Modal is not connected.");
  const file = Buffer.isBuffer(body);
  let response: Response;
  try {
    response = await fetch(at.url + path, {
      method, redirect: "follow", signal: AbortSignal.timeout(timeout),
      headers: { ...at.headers, ...(body ? { "content-type": file ? "application/gzip" : "application/json" } : {}) },
      body: file ? new Uint8Array(body) : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ModalError("Modal did not answer.");
  }
  if (response.ok) return response;
  if (response.status === 401 || response.status === 403) throw new ModalError("Modal refused the proxy token.", response.status);
  const detail = await response.json().catch(() => null) as { error?: unknown } | null;
  throw new ModalError(typeof detail?.error === "string" ? detail.error.slice(0, 500) : `Modal answered with error ${response.status}.`, response.status);
}

const read = async <T>(schema: z.ZodType<T>, response: Response) => {
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new ModalError("Modal sent an answer the app does not understand.");
  return parsed.data;
};
const LONG = 10 * 60_000;

export const modal = {
  health: async () => read(health, await call("GET", "/health")),
  /** Final quality takes days on ordinary processors, so it is offered only with graphics cards. */
  async qualities(): Promise<Quality[]> {
    const { gpu, qualities } = await modal.health();
    return gpu ? qualities : qualities.filter((quality) => quality !== "final");
  },
  start: async (request: RenderRequest) => read(status, await call("POST", "/renders", request)),
  status: async (id: string) => read(status, await call("GET", `/renders/${id}`)),
  cancel: async (id: string) => read(status, await call("DELETE", `/renders/${id}`)),
  video: (id: string) => call("GET", `/renders/${id}/video`, undefined, LONG),
  async putBundle(sha256: string, data: Buffer) { await call("PUT", `/bundles/${sha256}`, data, LONG); },
  startJob: async (job: { id: string; kind: JobKind; bundle?: string; input: unknown }) => read(jobStatus, await call("POST", "/jobs", job)),
  job: async (id: string) => read(jobStatus, await call("GET", `/jobs/${id}`)),
  cancelJob: async (id: string) => read(jobStatus, await call("DELETE", `/jobs/${id}`)),
  jobFile: (id: string, name: string) => call("GET", `/jobs/${id}/files/${name}`, undefined, LONG),
};

/* Prices, in millionths of a dollar. modal/studio.py has the same limits; tests/renders.test.ts compares them. */

export type Drawer = "cpu" | "T4";
const RATE = tuning.microsPerSecond;

/** The most seconds one container may spend on this many frames. */
export const drawLimit = (quality: Quality, hardware: Drawer, frames: number) => {
  const speed = tuning.qualities[quality][hardware], limit = tuning.partLimit;
  return Math.ceil(limit.base + speed.load * limit.load + speed.frame * limit.frame * frames);
};
/** Tasks that each stop at their limit, the few that may run twice, and the task that joins them. */
const most = (limits: number[], rate: number) => (limits.reduce((a, b) => a + b, 0) + Math.ceil(limits.length / 10) * Math.max(...limits)) * rate + tuning.jobSeconds.last * RATE.small;

export const renderReserve = (quality: Quality, hardware: Drawer, frames: number, parts: number) =>
  most(Array<number>(parts).fill(drawLimit(quality, hardware, Math.ceil(frames / parts))), RATE[hardware]);

/** The most a job can cost, whichever hardware it gets. */
export function jobReserve(kind: JobKind, input: unknown) {
  if (kind !== "stills") return 2 * tuning.jobSeconds[kind] * RATE.small;
  const { times, quality, checks } = input as { times: number[]; quality: Quality; checks: boolean };
  return Math.max(...(["cpu", "T4"] as const).map((hardware) => {
    const speed = tuning.qualities[quality][hardware], each = Math.max(1, Math.round(speed.load / speed.frame));
    const limits = Array<number>(Math.ceil(times.length / each)).fill(drawLimit(quality, hardware, each));
    return most(checks ? [...limits, tuning.jobSeconds.checks] : limits, RATE[hardware]);
  }));
}

/** What the reported seconds cost. The short last task counts at the price of the others. */
export const used = (hardware: string, seconds: number) => Math.ceil(seconds * (hardware in RATE ? RATE[hardware as keyof typeof RATE] : RATE.T4));
export const jobCost = ({ hardware, seconds }: Pick<JobStatus, "hardware" | "seconds">) => used(hardware, seconds);
