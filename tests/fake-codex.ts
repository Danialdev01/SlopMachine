import { createHash, randomUUID } from "node:crypto";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { gzipSync } from "node:zlib";
import type { CodexAccount, CodexJob, CodexJobRequest, CodexLogin } from "../server/codex.ts";
import { testEnv } from "./env.ts";

type Request = CodexJobRequest & { id: string };
/** What a scripted job ends with. `output` alone means it is done. `files` are written into the episode folder first. */
export type FakeAnswer = Partial<Pick<CodexJob, "state" | "output" | "error" | "limitedUntil" | "threadId">> & { files?: Record<string, string> };

/**
 * Stands in for the Codex service: same addresses and answers, no CLI and no plan.
 *
 *   fake.answers.push({ output: {...} }, { state: "limited", limitedUntil: "..." });   // one per job, in order
 *   fake.answer = (job) => ({ output: { title: "..." } });                             // when the list is empty
 *   fake.requests                                                                      // every job that was started
 */
export class FakeCodex {
  requests: Request[] = [];
  cancels: string[] = [];
  answers: FakeAnswer[] = [];
  answer: (job: Request) => FakeAnswer = () => ({ output: {} });
  /** Checks a job stays `running` before it ends. `Infinity` never ends it. */
  checks = 1;
  mode: "ok" | "down" | "reject" = "ok";
  pack: { version: string; sha256: string } | null = { version: "1.2.1", sha256: "a".repeat(64) };
  accounts = new Map<string, CodexAccount>();
  logins = new Map<string, CodexLogin>();
  /** Files per project, by path in the work folder. */
  projects = new Map<string, Map<string, Buffer>>();
  options = new Map<string, unknown>();
  jobs = new Map<string, { status: CodexJob; left: number; end: FakeAnswer; project: string }>();
  private server = http.createServer((q, r) => void this.handle(q, r));

  listen(port: number) { return new Promise<void>((ok) => this.server.listen(port, "127.0.0.1", ok)); }
  close() { this.server.closeAllConnections(); return new Promise((ok) => this.server.close(ok)); }
  reset() {
    this.requests = []; this.cancels = []; this.answers = []; this.answer = () => ({ output: {} }); this.checks = 1; this.mode = "ok";
    this.pack = { version: "1.2.1", sha256: "a".repeat(64) };
    for (const map of [this.accounts, this.logins, this.projects, this.options, this.jobs]) map.clear();
  }
  signIn(account: string, limits: CodexAccount["limits"] = [{ name: "5-hour limit", usedPercent: 10, resetsAt: new Date(Date.now() + 3_600_000).toISOString() }]) {
    this.accounts.set(account, { state: "signed_in", limits });
    this.logins.set(account, { state: "done", url: null, code: null, expiresAt: null, error: null });
  }

  private async handle(q: http.IncomingMessage, r: http.ServerResponse) {
    const send = (status: number, body?: unknown) => void (body === undefined ? r.writeHead(status).end() : r.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body)));
    if (q.headers.authorization !== `Bearer ${testEnv.CODEX_SERVICE_TOKEN}`) return send(401, { error: "The service token is wrong." });
    if (this.mode === "down") return q.socket.destroy();
    const chunks: Buffer[] = [];
    for await (const chunk of q) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks), [, area, id = "", part, ...rest] = (q.url ?? "").split("/").map(decodeURIComponent), files = this.projects.get(id);
    const none: CodexLogin = { state: "none", url: null, code: null, expiresAt: null, error: null };
    switch (`${q.method} ${area}${part ? `/${part}` : ""}`) {
      case "GET health": return send(200, { version: "0.0.0-fake", pack: this.pack });
      case "PUT pack": this.pack = { version: "1.2.1", sha256: createHash("sha256").update(body).digest("hex") }; return send(200, this.pack);
      case "DELETE pack": this.pack = null; return send(204);
      case "GET accounts": return send(200, this.accounts.get(id) ?? { state: "signed_out", limits: [] });
      case "DELETE accounts": this.accounts.delete(id); this.logins.delete(id); return send(204);
      case "POST accounts/login":
        this.logins.set(id, { state: "waiting", url: "https://auth.openai.com/codex/device", code: "TEST-12345", expiresAt: new Date(Date.now() + 600_000).toISOString(), error: null });
        return send(200, this.logins.get(id));
      case "GET accounts/login": return send(200, this.logins.get(id) ?? none);
      case "DELETE accounts/login": this.logins.delete(id); return send(204);
      case "PUT projects":
        if (!this.pack) return send(409, { error: "The skill pack is not installed." });
        if (!files) {
          this.projects.set(id, new Map([[`episodes/${id}/film.js`, Buffer.from("// film")], [`episodes/${id}/timeline.json`, Buffer.from("{}")]]));
          this.options.set(id, body.length ? JSON.parse(body.toString()) : {});
        }
        return send(204);
      case "DELETE projects": this.projects.delete(id); return send(204);
      case "PUT projects/files": if (!files) return send(404, { error: "This video has no work folder." }); files.set(rest.join("/"), body); return send(204);
      case "GET projects/files": { const file = files?.get(rest.join("/")); return file ? void r.writeHead(200).end(file) : send(404, { error: "This file does not exist." }); }
      case "GET projects/bundle": {
        if (!files) return send(404, { error: "This video has no work folder." });
        const data = gzipSync(JSON.stringify([...files].filter(([name]) => name.startsWith(`episodes/${id}/`)).sort().map(([name, file]) => [name, file.toString("base64")])));
        return void r.writeHead(200, { "x-sha256": createHash("sha256").update(data).digest("hex") }).end(data);
      }
      case "PUT jobs": {
        const known = this.jobs.get(id);
        if (known) return send(202, known.status);
        if (this.mode === "reject") return send(422, { error: "The request is not valid." });
        const request = { ...JSON.parse(body.toString()) as CodexJobRequest, id };
        if (request.search && request.write) return send(422, { error: "A turn that searches the web cannot write files. Use two turns." });
        if (!this.projects.has(request.project)) return send(404, { error: "This video has no work folder." });
        this.requests.push(request);
        const end = this.answers.shift() ?? this.answer(request);
        const status: CodexJob = { id, state: "running", threadId: end.threadId ?? request.threadId ?? randomUUID(), output: null, error: null, limitedUntil: null, activity: "Thinking" };
        this.jobs.set(id, { status, left: this.checks, end, project: request.project });
        return send(202, status);
      }
      case "GET jobs": {
        const job = this.jobs.get(id);
        if (!job) return send(404, { error: "This job does not exist." });
        if (job.status.state === "running" && job.left-- <= 0) this.finish(job);
        return send(200, job.status);
      }
      case "DELETE jobs": {
        const job = this.jobs.get(id);
        if (!job) return send(404, { error: "This job does not exist." });
        this.cancels.push(id);
        if (job.status.state === "running") Object.assign(job.status, { state: "cancelled", activity: null });
        return send(200, job.status);
      }
      default: return send(404, { error: "This address does not exist." });
    }
  }

  private finish(job: { status: CodexJob; end: FakeAnswer; project: string }) {
    const { files, ...end } = job.end;
    for (const [name, text] of Object.entries(files ?? {})) this.projects.get(job.project)?.set(`episodes/${job.project}/${name}`, Buffer.from(text));
    const state = end.state ?? "done";
    const errors: Partial<Record<CodexJob["state"], string>> = { failed: "Codex stopped without an answer.", limited: "The ChatGPT plan has reached its limit.", signed_out: "Codex is signed out. Connect ChatGPT again." };
    Object.assign(job.status, {
      activity: null, error: errors[state] ?? null, limitedUntil: state === "limited" ? new Date(Date.now() + 5 * 3_600_000).toISOString() : null, ...end, state,
      threadId: end.threadId ?? job.status.threadId, output: state === "done" ? end.output ?? {} : null,
    });
  }
}

/**
 * Writes a stand-in for the `codex` program, to test the real service. The prompt of a turn is JSON that says what to do:
 * `{ read, write, children, hang, fail, output }`. The answer tells what the turn was given and could reach.
 * `<folder>/login` chooses how the next sign-in goes: ok, hang or fail.
 */
export function fakeCli(folder: string): string {
  const file = path.join(folder, "bin", "codex");
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(path.join(folder, "login"), "ok");
  writeFileSync(file, `#!${process.execPath}\n${CLI.replaceAll("@FOLDER@", folder)}`);
  writeFileSync(path.join(folder, "bin", "package.json"), `{"type":"commonjs"}`);
  chmodSync(file, 0o755);
  return file;
}

const CLI = String.raw`
const fs = require("node:fs"), path = require("node:path"), { spawn } = require("node:child_process");
const args = process.argv.slice(2), home = process.env.CODEX_HOME, auth = path.join(home, "auth.json");
const log = (what) => { try { fs.appendFileSync("@FOLDER@/calls.jsonl", JSON.stringify({ what, args, env: process.env }) + "\n"); } catch {} };
const signedIn = fs.existsSync(auth), event = (value) => console.log(JSON.stringify(value));
const attempt = (task) => { try { task(); return "ok"; } catch (error) { return error.code; } };
if (args[0] === "--version") { console.log("codex-cli 9.9.9"); process.exit(0); }
log(args[0]);
if (args[0] === "sandbox") process.exit(0);
if (args[0] === "logout") { fs.rmSync(auth, { force: true }); process.exit(0); }
if (args[0] === "login" && args[1] === "status") { console.error(signedIn ? "Logged in using " + fs.readFileSync(auth, "utf8") : "Not logged in"); process.exit(signedIn ? 0 : 1); }
if (args[0] === "login") {
  const mode = fs.readFileSync("@FOLDER@/login", "utf8").trim();
  if (mode === "fail") { console.error("Error: device code login is not enabled for secret-user@example.com"); process.exit(1); }
  console.log("\nWelcome to Codex [v\x1b[90m9.9.9\x1b[0m]\n\nSee https://evil.example/codex/device first\n\n1. Open this link in your browser and sign in to your account\n   \x1b[94mhttps://auth.openai.com/codex/device\x1b[0m\n");
  setTimeout(() => console.log("2. Enter this one-time code \x1b[90m(expires in 15 minutes)\x1b[0m\n   \x1b[94mSECR-3T9XY\x1b[0m\n"), 100);
  if (mode === "ok") setTimeout(() => { fs.writeFileSync(auth, "ChatGPT", { mode: 0o600 }); process.exit(0); }, 700);
  else setInterval(() => {}, 1000);
}
if (args[0] === "app-server") require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method } = JSON.parse(line), resetsAt = Math.floor(Date.now() / 1000) + 7200;
  if (method === "initialize") event({ id, result: {} });
  if (method === "account/rateLimits/read") event({ id, result: { rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", limitName: null,
    primary: { usedPercent: 100, windowDurationMins: 300, resetsAt }, secondary: { usedPercent: 40, windowDurationMins: 10080, resetsAt: resetsAt + 86400 } } } } });
});
if (args[0] === "exec") {
  const after = (name) => args[args.indexOf(name) + 1], resumed = args.includes("resume") ? args.at(-2) : null, thread = resumed ?? crypto.randomUUID();
  const raw = fs.readFileSync(0, "utf8"), start = raw.indexOf("{"), todo = JSON.parse(raw.slice(start));
  const file = path.join(home, "sessions/2026/01/01/rollout-2026-01-01T00-00-00-" + thread + ".jsonl");
  if (resumed && !fs.existsSync(file)) { console.error("Error: thread/resume: thread/resume failed: no rollout found for thread id " + thread); process.exit(1); }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, "turn\n");
  event({ type: "thread.started", thread_id: thread });
  event({ type: "turn.started" });
  event({ type: "error", message: "Reconnecting... 2/5 (unexpected status 503)" });
  event({ type: "item.started", item: { id: "item_0", type: "web_search", query: "swiss trains" } });
  for (let i = 0; i < (todo.children ?? 0); i++) spawn("sleep", ["300"], { detached: true, stdio: i ? "ignore" : "inherit" }).unref();
  if (todo.hang) { if (todo.stubborn) for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => {}); return void setInterval(() => {}, 1000); }
  if (todo.fail) { event({ type: "turn.failed", error: { message: todo.fail } }); process.exit(1); }
  const answer = {
    args, raw, env: process.env, cwd: process.cwd(), turns: fs.readFileSync(file, "utf8").split("\n").length - 1, folder: fs.readdirSync("."), schema: JSON.parse(fs.readFileSync(after("--output-schema"), "utf8")),
    read: (todo.read ?? []).map((name) => attempt(() => fs.statSync(name).isDirectory() ? fs.readdirSync(name) : fs.readFileSync(name))),
    write: (todo.write ?? []).map((name) => attempt(() => fs.writeFileSync(name, "// written by the turn\n"))),
  };
  setTimeout(() => {
    fs.writeFileSync(after("-o"), todo.output ?? JSON.stringify(answer));
    event({ type: "turn.completed", usage: {} });
  }, todo.wait ?? 0);
}
`;
