import { z } from "zod";
import { env } from "./env.ts";

const MB = 1024 * 1024;
const packInfo = z.object({ version: z.string(), sha256: z.string().regex(/^[0-9a-f]{64}$/) });
const health = z.object({ version: z.string(), pack: packInfo.nullable() });
const account = z.object({
  state: z.enum(["signed_out", "signed_in"]),
  limits: z.array(z.object({ name: z.string(), usedPercent: z.number(), resetsAt: z.iso.datetime().nullable() })),
});
const login = z.object({
  state: z.enum(["none", "waiting", "done", "expired", "failed"]),
  url: z.url({ protocol: /^https$/, hostname: /(^|\.)(openai|chatgpt)\.com$/ }).nullable(),
  code: z.string().max(40).nullable(), expiresAt: z.iso.datetime().nullable(), error: z.string().nullable(),
});
const job = z.object({
  id: z.string(), state: z.enum(["queued", "running", "done", "failed", "limited", "signed_out", "cancelled"]),
  threadId: z.string().nullable(), output: z.unknown(), error: z.string().nullable(), limitedUntil: z.iso.datetime().nullable(), activity: z.string().nullable(),
});
export type CodexAccount = z.infer<typeof account>;
export type CodexLogin = z.infer<typeof login>;
export type CodexJob = z.infer<typeof job>;
export type CodexJobRequest = {
  account: string; project: string; threadId?: string | null; prompt: string; schema: Record<string, unknown>;
  /** Paths in the work folder. */
  images?: string[];
  /** Web search. Such a turn has no files and no commands, so it cannot be combined with `write`. */
  search?: boolean; write?: boolean; model?: string; effort?: string; timeoutSeconds: number; apiKey?: string;
};

/** `refused` means the service answered and did nothing, so trying again will not help. */
export class CodexError extends Error {
  constructor(message: string, readonly status = 0) { super(message); }
  get refused() { return this.status >= 400 && this.status < 500 && this.status !== 408 && this.status !== 429; }
}

async function call(method: string, path: string, body?: unknown, seconds = 30) {
  if (!env.CODEX_SERVICE_TOKEN) throw new CodexError("The Codex service is not set up.");
  const binary = body instanceof Uint8Array;
  let response: Response;
  try {
    response = await fetch(env.CODEX_SERVICE_URL.replace(/\/$/, "") + path, {
      method, redirect: "error", signal: AbortSignal.timeout(seconds * 1000),
      headers: { Authorization: `Bearer ${env.CODEX_SERVICE_TOKEN}`, ...(body === undefined ? {} : { "content-type": binary ? "application/octet-stream" : "application/json" }) },
      body: body === undefined ? undefined : binary ? body as Uint8Array<ArrayBuffer> : JSON.stringify(body),
    });
  } catch { throw new CodexError("The Codex service did not answer."); }
  if (response.ok) return response;
  const detail = await response.json().catch(() => null) as { error?: unknown } | null;
  throw new CodexError(typeof detail?.error === "string" ? detail.error.slice(0, 500) : `The Codex service answered with error ${response.status}.`, response.status);
}

async function read<T>(schema: z.ZodType<T>, response: Response): Promise<T> {
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new CodexError("The Codex service sent an answer the app does not understand.");
  return parsed.data;
}
async function bytes(response: Response) {
  try { return Buffer.from(await response.arrayBuffer()); } catch { throw new CodexError("The Codex service stopped in the middle of a file."); }
}

const at = (area: string, id: string, more = "") => `/${area}/${encodeURIComponent(id)}${more}`;
const file = (project: string, path: string) => at("projects", project, `/files/${path.split("/").map(encodeURIComponent).join("/")}`);

export const codex = {
  health: async () => read(health, await call("GET", "/health")),
  account: async (id: string) => read(account, await call("GET", at("accounts", id), undefined, 45)),
  signOut: async (id: string) => { await call("DELETE", at("accounts", id), undefined, 60); },
  startLogin: async (id: string) => read(login, await call("POST", at("accounts", id, "/login"), undefined, 45)),
  login: async (id: string) => read(login, await call("GET", at("accounts", id, "/login"))),
  cancelLogin: async (id: string) => { await call("DELETE", at("accounts", id, "/login")); },
  installPack: async (zip: Uint8Array) => read(packInfo, await call("PUT", "/pack", zip, 5 * 60)),
  removePack: async () => { await call("DELETE", "/pack"); },
  createProject: async (id: string, options: { example?: string; with?: string[] } = {}) => { await call("PUT", at("projects", id), options, 90); },
  removeProject: async (id: string) => { await call("DELETE", at("projects", id), undefined, 60); },
  /** At most 50 MB. */
  putFile: async (project: string, path: string, data: Uint8Array | string) => {
    const content = typeof data === "string" ? new TextEncoder().encode(data) : data;
    if (content.length > 50 * MB) throw new CodexError("This file is too big.", 413);
    await call("PUT", file(project, path), content, 120);
  },
  getFile: async (project: string, path: string) => bytes(await call("GET", file(project, path), undefined, 120)),
  /** The episode as tar.gz, ready for `modal.putBundle`. */
  bundle: async (project: string): Promise<{ sha256: string; data: Buffer }> => {
    const response = await call("GET", at("projects", project, "/bundle"), undefined, 5 * 60);
    const data = await bytes(response), sha256 = response.headers.get("x-sha256") ?? "";
    if (Buffer.from(await crypto.subtle.digest("SHA-256", data)).toString("hex") !== sha256) throw new CodexError("The episode did not arrive complete.");
    return { sha256, data };
  },
  startJob: async (id: string, request: CodexJobRequest) => read(job, await call("PUT", at("jobs", id), request, 60)),
  job: async (id: string) => read(job, await call("GET", at("jobs", id))),
  cancelJob: async (id: string) => read(job, await call("DELETE", at("jobs", id))),
};
