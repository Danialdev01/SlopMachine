// The Codex service: keeps ChatGPT sign-ins and runs Codex turns for the app. See documentation/contract.md.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { chmod, mkdir, rm } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { installedPack, installPack, PACK_LIMITS, PackError } from "../server/pack.ts";
import { cancelLogin, cancelLogins, loginStatus, readLimits, signedIn, signOut, startLogin } from "./accounts.ts";
import { cliVersion, DATA, PACK, SANDBOX, sandboxWorks } from "./cli.ts";
import { bundle, createProject, FILE_LIMIT, HttpError, projectDir, readProjectFile, writeProjectFile } from "./files.ts";
import { accountBusy, cancelJob, id, jobBody, jobStatus, loadJobs, startJob, stopJobs } from "./jobs.ts";

process.umask(0o077);
const digest = (text: string) => createHash("sha256").update(text).digest();
const token = process.env.CODEX_SERVICE_TOKEN ?? "";
if (token.length < 32) throw new Error("Set CODEX_SERVICE_TOKEN to a random value of at least 32 characters.");
const expected = digest(`Bearer ${token}`);

const projectBody = z.strictObject({
  example: z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}$/).nullish(),
  with: z.array(z.string().regex(/^[a-z]+\/[A-Za-z0-9_]+(\.js)?$/).max(80)).max(40).nullish(),
});

async function body(request: http.IncomingMessage, limit: number): Promise<Buffer> {
  if (Number(request.headers["content-length"] ?? 0) > limit) throw new HttpError(413, "This is too big.");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    if ((size += chunk.length) > limit) throw new HttpError(413, "This is too big.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function json<T>(request: http.IncomingMessage, schema: z.ZodType<T>): Promise<T> {
  let value: unknown;
  const text = (await body(request, 2 * 1024 * 1024)).toString("utf8");
  try { value = text ? JSON.parse(text) : {}; } catch { throw new HttpError(400, "The request is not JSON."); }
  const parsed = schema.safeParse(value);
  // Names only: the request may hold a key.
  if (!parsed.success) throw new HttpError(422, `The request is not valid: ${[...new Set(parsed.error.issues.map((issue) => issue.path.join(".") || issue.code))].join(", ")}.`);
  return parsed.data;
}

let installing: Promise<unknown> = Promise.resolve();
const oneAtATime = <T>(task: () => Promise<T>) => { const result = installing.then(task, task); installing = result.catch(() => {}); return result; };

async function putPack(request: http.IncomingMessage) {
  const file = path.join(DATA, `upload-${randomBytes(6).toString("hex")}.zip`);
  let size = 0;
  try {
    await pipeline(request, async function* (source) {
      for await (const chunk of source as AsyncIterable<Buffer>) {
        if ((size += chunk.length) > PACK_LIMITS.zip) throw new HttpError(413, "This ZIP is too big.");
        yield chunk;
      }
    }, createWriteStream(file, { mode: 0o600 }));
    return await oneAtATime(() => installPack(file, PACK));
  } catch (error) {
    if (error instanceof PackError) throw new HttpError(422, error.message);
    throw error;
  } finally { await rm(file, { force: true }); }
}

const accountStatus = async (account: string) => {
  const state = await signedIn(account);
  return { state: state ? "signed_in" : "signed_out", limits: state ? await readLimits(account, accountBusy(account)) : [] };
};

async function answer(request: http.IncomingMessage, response: http.ServerResponse) {
  const send = (status: number, value?: unknown) => value === undefined ? void response.writeHead(status).end()
    : void response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(value));
  if (!timingSafeEqual(digest(request.headers.authorization ?? ""), expected)) throw new HttpError(401, "The service token is wrong.");
  const url = (request.url ?? "").split("?")[0]!;
  let parts: string[];
  try { parts = url.split("/").slice(1).map(decodeURIComponent); } catch { throw new HttpError(400, "This address is not valid."); }
  const [area, name = "", part, ...rest] = parts, method = request.method ?? "";
  const route = `${method} ${area}${name ? "/:id" : ""}${part ? `/${part}` : ""}`;
  if (name && !id.safeParse(name).success) throw new HttpError(400, "This id is not valid.");
  if (rest.length && part !== "files") throw new HttpError(404, "This address does not exist.");

  switch (route) {
    case "GET health": return send(200, { version: await cliVersion(), pack: await installedPack(PACK) });
    case "PUT pack": return send(200, await putPack(request));
    case "DELETE pack": await oneAtATime(() => rm(PACK, { recursive: true, force: true })); return send(204);

    case "GET accounts/:id": return send(200, await accountStatus(name));
    case "DELETE accounts/:id": await stopJobs((job) => job.account === name); await signOut(name); return send(204);
    case "POST accounts/:id/login": return send(200, await startLogin(name));
    case "GET accounts/:id/login": return send(200, loginStatus(name));
    case "DELETE accounts/:id/login": await cancelLogin(name); return send(204);

    case "PUT projects/:id": {
      const options = await json(request, projectBody);
      await createProject(name, { example: options.example ?? undefined, with: options.with ?? undefined });
      return send(204);
    }
    case "DELETE projects/:id": await stopJobs((job) => job.project === name); await rm(projectDir(name), { recursive: true, force: true }); return send(204);
    case "PUT projects/:id/files": await writeProjectFile(name, rest.join("/"), await body(request, FILE_LIMIT)); return send(204);
    case "GET projects/:id/files": {
      const data = await readProjectFile(name, rest.join("/"));
      return void response.writeHead(200, { "content-type": "application/octet-stream", "content-length": data.length, "cache-control": "no-store" }).end(data);
    }
    case "GET projects/:id/bundle": {
      const packed = await bundle(name);
      try {
        response.writeHead(200, { "content-type": "application/gzip", "content-length": packed.size, "x-sha256": packed.sha256 });
        await pipeline(createReadStream(packed.file), response);
      } finally { await packed.remove(); }
      return;
    }

    case "PUT jobs/:id": return send(202, await startJob(name, await json(request, jobBody)));
    case "GET jobs/:id": return send(200, jobStatus(name));
    case "DELETE jobs/:id": return send(200, await cancelJob(name));
    default: throw new HttpError(404, "This address does not exist.");
  }
}

for (const dir of ["accounts", "projects", "jobs", "run"]) { await mkdir(path.join(DATA, dir), { recursive: true, mode: 0o700 }); await chmod(path.join(DATA, dir), 0o700); }
await loadJobs();
await mkdir(path.join(DATA, "run"), { recursive: true, mode: 0o700 });

const server = http.createServer((request, response) => {
  answer(request, response).catch((error: unknown) => {
    const known = error instanceof HttpError;
    // The kind of error only: messages may hold paths or a person's text.
    if (!known) console.error(`${request.method} failed: ${error instanceof Error ? (error as NodeJS.ErrnoException).code ?? error.name : "unknown"}`);
    if (response.headersSent) return void response.destroy();
    // The rest of a refused upload is not read.
    response.writeHead(known ? error.status : 500, { "content-type": "application/json", ...(request.complete ? {} : { connection: "close" }) })
      .end(JSON.stringify({ error: known ? error.message : "The Codex service had a problem." }));
  });
});
server.requestTimeout = 10 * 60_000;
server.listen(Number(process.env.PORT || 3200), () => console.log("The Codex service is listening."));
void sandboxWorks().then((works) => { if (!works) console.error(`The ${SANDBOX} sandbox does not start on this server, so no Codex turn will run. See documentation about CODEX_SANDBOX.`); });

let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => {
  if (stopping) return;
  stopping = true;
  server.close();
  void Promise.allSettled([stopJobs(() => true, "restart"), cancelLogins()]).then(() => process.exit(0));
});
