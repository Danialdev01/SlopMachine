import { z } from "zod";
import type { Quality } from "./db/schema.ts";
import { env } from "./env.ts";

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

/** `refused` means Modal answered and did not start or change anything, so trying again will not help. */
export class ModalError extends Error {
  constructor(message: string, readonly status = 0) { super(message); }
  get refused() { return this.status >= 400 && this.status < 500 && this.status !== 408 && this.status !== 429; }
}

export const modalReady = () => Boolean(env.MODAL_RENDER_URL && env.MODAL_PROXY_TOKEN_ID && env.MODAL_PROXY_TOKEN_SECRET);

async function call(method: string, path: string, body?: unknown, timeout = 60_000) {
  if (!modalReady()) throw new ModalError("Modal is not connected.");
  let response: Response;
  try {
    response = await fetch(env.MODAL_RENDER_URL!.replace(/\/$/, "") + path, {
      method, redirect: "follow", signal: AbortSignal.timeout(timeout),
      headers: {
        "Modal-Key": env.MODAL_PROXY_TOKEN_ID!, "Modal-Secret": env.MODAL_PROXY_TOKEN_SECRET!,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ModalError("Modal did not answer.");
  }
  if (response.ok) return response;
  if (response.status === 401 || response.status === 403) throw new ModalError("Modal refused the proxy token.", response.status);
  const detail = await response.json().catch(() => null) as { error?: unknown } | null;
  throw new ModalError(typeof detail?.error === "string" ? detail.error.slice(0, 500) : `Modal answered with error ${response.status}.`, response.status);
}

const read = async (response: Response) => {
  const parsed = status.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new ModalError("Modal sent an answer the app does not understand.");
  return parsed.data;
};

export const modal = {
  async qualities(): Promise<Quality[]> {
    const parsed = z.object({ qualities: z.array(z.enum(["preview", "final"])) }).safeParse(await (await call("GET", "/health", undefined, 30_000)).json());
    if (!parsed.success) throw new ModalError("Modal sent an answer the app does not understand.");
    return parsed.data.qualities;
  },
  start: async (id: string, scene: string, quality: Quality) => read(await call("POST", "/renders", { id, scene, quality })),
  status: async (id: string) => read(await call("GET", `/renders/${id}`)),
  cancel: async (id: string) => read(await call("DELETE", `/renders/${id}`)),
  video: (id: string) => call("GET", `/renders/${id}/video`, undefined, 10 * 60_000),
};
