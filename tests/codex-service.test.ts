import { type ChildProcess, execFileSync, spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { codex, CodexError, type CodexJob, type CodexJobRequest } from "../server/codex.ts";
import { CODEX_PORT, testEnv } from "./env.ts";
import { fakeCli } from "./fake-codex.ts";

// The real service with a stand-in for the CLI. Nothing here signs in or calls OpenAI.
const PACK = "documentation/segment-zero-style/private/segment-zero-style-1.2.1.zip";
const hasPack = existsSync(PACK);
// Debian 12's setpriv has no Landlock rules yet. TEST_SETPRIV names one that has.
const SETPRIV = process.env.TEST_SETPRIV ?? "setpriv";
const landlock = spawnSync(SETPRIV, ["--no-new-privs", "--landlock-access", "fs", "--landlock-rule", "path-beneath:execute,read-file,read-dir:/", "true"]).status === 0;

const root = mkdtempSync("/tmp/slopmachine-codex-"), data = path.join(root, "data"), cli = path.join(root, "cli");
const secrets = { ENCRYPTION_KEY: "leak-1", OPENAI_API_KEY: "leak-2", CODEX_API_KEY: "leak-3", CODEX_ACCESS_TOKEN: "leak-4", DATABASE_URL: "leak-5", NODE_OPTIONS: "", MY_VALUE: "leak-6" };
let service: ChildProcess, log = "";

async function startService(extra: Record<string, string> = {}) {
  service = spawn(process.execPath, ["--import", "tsx", "codex/index.ts"], {
    env: { PATH: process.env.PATH, HOME: root, ...secrets, PORT: String(CODEX_PORT), CODEX_DATA: data, CODEX_SERVICE_TOKEN: testEnv.CODEX_SERVICE_TOKEN,
      CODEX_BIN: path.join(cli, "bin/codex"), CODEX_LOGIN_SECONDS: "3", CODEX_SANDBOX: "danger-full-access", CODEX_SETPRIV: SETPRIV, ...extra },
  });
  for (const stream of [service.stdout!, service.stderr!]) stream.on("data", (chunk) => { log += chunk; });
  for (let i = 0; i < 100; i++) { try { await codex.health(); return; } catch { await sleep(100); } }
  throw new Error(`The service did not start: ${log}`);
}
async function stopService(signal: NodeJS.Signals = "SIGTERM") {
  if (service.exitCode !== null || service.signalCode !== null) return;
  const gone = new Promise((resolve) => service.once("exit", resolve));
  service.kill(signal);
  await gone;
}

const signIn = (account: string, how = "ChatGPT") => { mkdirSync(path.join(data, "accounts", account), { recursive: true }); writeFileSync(path.join(data, "accounts", account, "auth.json"), how); };
type Todo = { read?: string[]; write?: string[]; children?: number; hang?: boolean; stubborn?: boolean; fail?: string; output?: string; wait?: number };
const start = (account: string, todo: Todo, more: Partial<CodexJobRequest> = {}, id: string = randomUUID()) =>
  codex.startJob(id, { account, project: "video", prompt: JSON.stringify(todo), schema: { type: "object" }, timeoutSeconds: 60, ...more });
async function until(id: string, done: (job: CodexJob) => boolean = (job) => !["queued", "running"].includes(job.state)) {
  for (let i = 0; i < 300; i++) { const job = await codex.job(id); if (done(job)) return job; await sleep(50); }
  throw new Error("The job took too long.");
}
type Answer = { args: string[]; raw: string; env: Record<string, string>; cwd: string; turns: number; folder: string[]; schema: unknown; read: string[]; write: string[] };
const turn = async (...args: Parameters<typeof start>) => { const job = await until((await start(...args)).id); return { ...job, answer: job.output as Answer }; };
const marked = (job: string) => readdirSync("/proc").filter((pid) => { try { return /^\d+$/.test(pid) && readFileSync(`/proc/${pid}/environ`, "utf8").includes(`SLOPMACHINE_JOB=${job}`) && !readFileSync(`/proc/${pid}/stat`, "utf8").includes(") Z"); } catch { return false; } });
const refused = (task: Promise<unknown>, status: number) => expect(task).rejects.toSatisfy((error) => error instanceof CodexError && error.status === status && error.refused);
const raw = (method: string, address: string, headers: Record<string, string> = {}, body?: string) => new Promise<number>((resolve, reject) => {
  http.request({ port: CODEX_PORT, host: "127.0.0.1", method, path: address, headers: { authorization: `Bearer ${testEnv.CODEX_SERVICE_TOKEN}`, ...headers } }, (r) => { r.resume(); resolve(r.statusCode!); }).on("error", reject).end(body);
});

beforeAll(async () => {
  if (!hasPack) return;
  mkdirSync(data);
  fakeCli(cli);
  await startService();
  await refused(codex.createProject("video"), 409);
  await codex.installPack(readFileSync(PACK));
  await codex.createProject("video");
  for (const name of ["anna", "bert", "carl", "dora", "emil", "finn"]) signIn(name);
});
afterAll(async () => { if (hasPack) await stopService(); rmSync(root, { recursive: true, force: true }); });

describe.skipIf(!hasPack)("service", () => {
  test("asks for the token and says what is installed", async () => {
    expect(await raw("GET", "/health", { authorization: "Bearer wrong" })).toBe(401);
    expect(await codex.health()).toEqual({ version: "9.9.9", pack: { version: "1.2.1", sha256: expect.stringMatching(/^[0-9a-f]{64}$/) } });
  });

  test("refuses bad ids, paths, bodies and packs", async () => {
    for (const address of ["/accounts/..", "/accounts/%2e%2e%2fetc", "/projects/a%2Fb/bundle", "/accounts/.hidden", "/jobs/a.json"]) expect(await raw("GET", address)).toBe(400);
    expect(await raw("GET", "/accounts/anna/other")).toBe(404);
    expect(await raw("PUT", "/jobs/x1", {}, "{")).toBe(400);
    expect(await raw("PUT", "/jobs/x1", { "content-length": String(3 * 1024 * 1024) }, "")).toBe(413);
    await refused(start("anna", {}, { search: true, write: true }), 422);
    await refused(start("anna", {}, { model: "--yolo" }), 422);
    await refused(start("anna", {}, { effort: 'high"\nx="' }), 422);
    await refused(start("anna", {}, { images: ["../../accounts/anna/auth.json"] }), 400);
    await refused(start("anna", {}, { project: "nowhere" }), 404);
    await refused(codex.installPack(Buffer.from("not a zip at all, just some text")), 422);
    expect((await codex.health()).pack?.version).toBe("1.2.1");
  });
});

describe.skipIf(!hasPack)("work folders", () => {
  test("hold the episode, the shared engine, the skills and our instructions", async () => {
    const names = readdirSync(path.join(data, "projects/video"));
    expect(names.sort()).toEqual(["AGENTS.md", "engine", "episodes", "look_pack", "package.json", "skills", "tools"]);
    expect((await codex.getFile("video", "AGENTS.md")).toString()).toContain("Approvals happen in the app");
    expect((await codex.getFile("video", "skills/sz-visual/CATALOG.md")).length).toBeGreaterThan(1000);
    expect((await codex.getFile("video", "episodes/video/main.js")).length).toBeGreaterThan(100);
    await codex.putFile("video", "episodes/video/notes/a.txt", "mine");
    await codex.createProject("video", { example: "golden-spike" });
    expect((await codex.getFile("video", "episodes/video/notes/a.txt")).toString()).toBe("mine");
    await codex.createProject("example", { example: "golden-spike", with: ["props/hand_lantern.js"] });
    expect((await codex.getFile("example", "episodes/example/props/hand_lantern.js")).length).toBeGreaterThan(100);
    await refused(codex.createProject("other", { example: "nothing-here" }), 422);
    await refused(codex.createProject("other", { with: ["../../x"] }), 422);
    expect(existsSync(path.join(data, "projects/other"))).toBe(false);
    await codex.removeProject("example");
    await refused(codex.bundle("example"), 404);
  });

  test("let nobody out", async () => {
    signIn("anna");
    const episode = path.join(data, "projects/video/episodes/video");
    symlinkSync(path.join(data, "accounts"), path.join(episode, "door"));
    symlinkSync(path.join(data, "accounts/anna/auth.json"), path.join(episode, "key.json"));
    await refused(codex.getFile("video", "episodes/video/door/anna/auth.json"), 404);
    await refused(codex.getFile("video", "episodes/video/key.json"), 404);
    await refused(codex.putFile("video", "episodes/video/door/anna/auth.json", "x"), 400);
    await refused(codex.putFile("video", "engine/main.js", "x"), 400);
    expect(await raw("GET", "/projects/video/files/..%2F..%2Faccounts%2Fanna%2Fauth.json")).toBe(400);
    expect(await raw("GET", "/projects/video/files/../../accounts/anna")).toBe(400);
    await refused(codex.bundle("video"), 409);
    // Writing to the name of a link replaces the link, not the file behind it.
    await codex.putFile("video", "episodes/video/key.json", "{}");
    expect(readFileSync(path.join(data, "accounts/anna/auth.json"), "utf8")).toBe("ChatGPT");
    rmSync(path.join(episode, "door")); rmSync(path.join(episode, "key.json"));
  });

  test("become the same bundle every time", async () => {
    const first = await codex.bundle("video");
    await sleep(1100);
    expect((await codex.bundle("video")).sha256).toBe(first.sha256);
    const list = execFileSync("tar", ["-tzf", "-"], { input: first.data }).toString();
    expect(list).toContain("video/main.js");
    expect(list).not.toMatch(/AGENTS|skills/);
  });
});

describe.skipIf(!hasPack)("sign-in", () => {
  const mode = (value: string) => writeFileSync(path.join(cli, "login"), value);

  test("shows the link and the code, then signs in only this account", async () => {
    mode("ok");
    expect(await codex.login("gina")).toMatchObject({ state: "none" });
    const [login, same] = await Promise.all([codex.startLogin("gina"), codex.startLogin("gina")]);
    expect(login).toMatchObject({ state: "waiting", url: "https://auth.openai.com/codex/device", code: "SECR-3T9XY", error: null });
    expect(same).toEqual(login);
    for (let i = 0; i < 60 && (await codex.login("gina")).state === "waiting"; i++) await sleep(50);
    expect(await codex.login("gina")).toEqual({ state: "done", url: null, code: null, expiresAt: null, error: null });
    expect((await codex.account("gina")).state).toBe("signed_in");
    expect((await codex.account("hans")).state).toBe("signed_out");
    const home = path.join(data, "accounts/gina");
    expect(statSync(home).mode & 0o777).toBe(0o700);
    expect(readFileSync(path.join(home, "config.toml"), "utf8")).toContain('cli_auth_credentials_store = "file"');
    const starts = readFileSync(path.join(cli, "calls.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line) as { args: string[]; env: Record<string, string> });
    expect(starts.filter((call) => call.args[1] === "--device-auth" && call.env.CODEX_HOME === home)).toHaveLength(1);
    expect(JSON.stringify(starts)).not.toMatch(/leak-|test-codex-token/);
    await codex.signOut("gina");
    expect(existsSync(home)).toBe(false);
    expect((await codex.account("anna")).state).toBe("signed_in");
  });

  test("expires, can be stopped and can fail", async () => {
    mode("hang");
    await codex.startLogin("ida");
    await codex.cancelLogin("ida");
    expect((await codex.login("ida")).state).toBe("none");
    await codex.startLogin("ida");
    await sleep(3300);
    expect(await codex.login("ida")).toMatchObject({ state: "expired", url: null, code: null });
    mode("fail");
    const failed = await codex.startLogin("ida");
    expect(failed).toMatchObject({ state: "failed", error: "Turn on device code sign-in in ChatGPT's security settings, then try again." });
    const running = execFileSync("ps", ["-eo", "args"]).toString().split("\n").filter((line) => line.includes(cli) && line.includes("--device-auth"));
    expect(running).toEqual([]);
  });

  test("an account that would bill an API key counts as signed out", async () => {
    signIn("jan", "an API key");
    expect(await codex.account("jan")).toEqual({ state: "signed_out", limits: [] });
  });

  test("shows the plan's limits", async () => {
    expect((await codex.account("anna")).limits).toEqual([
      { name: "5-hour limit", usedPercent: 100, resetsAt: expect.any(String) }, { name: "Weekly limit", usedPercent: 40, resetsAt: expect.any(String) }]);
  });
});

describe.skipIf(!hasPack)("turns", () => {
  test("run once per id, with a clean environment, and can be continued", async () => {
    const first = await turn("bert", {}, { schema: { type: "object", title: "mine" }, model: "gpt-6.3-astra", effort: "high", write: true, images: ["look_pack/char_01_hero.jpg"] });
    expect(first).toMatchObject({ state: "done", error: null, activity: null, threadId: expect.any(String) });
    expect(await start("bert", { fail: "x" }, {}, first.id)).toMatchObject({ state: "done", threadId: first.threadId });
    const { args, env } = first.answer;
    expect(args).toEqual(expect.arrayContaining(["exec", "--json", "--skip-git-repo-check", "-m", "gpt-6.3-astra", 'model_reasoning_effort="high"', 'web_search="disabled"']));
    expect(args.some((arg) => arg.startsWith("--image=") && arg.endsWith("/look_pack/char_01_hero.jpg"))).toBe(true);
    expect(first.answer.schema).toEqual({ type: "object", title: "mine" });
    expect(first.answer.cwd).toBe(path.join(data, "projects/video"));
    expect(Object.keys(env).sort()).toEqual(["CI", "CODEX_HOME", "HOME", "LANG", "PATH", "SLOPMACHINE_JOB", "TERM", "TMPDIR", "TZ"]);
    const second = await turn("bert", {}, { threadId: first.threadId });
    expect(second.threadId).toBe(first.threadId);
    expect(second.answer.turns).toBe(2);
  });

  test("start again from the files when the thread is gone", async () => {
    const gone = randomUUID(), job = await turn("bert", {}, { threadId: gone });
    expect(job.state).toBe("done");
    expect(job.threadId).not.toBe(gone);
    expect(job.answer.raw).toContain("NOTES.md");
  });

  test("with an API key leave the sign-in alone and keep the thread", async () => {
    const before = await turn("carl", {});
    const paid = await turn("carl", {}, { threadId: before.threadId, apiKey: "sk-test-0123456789" });
    expect(paid.answer).toMatchObject({ turns: 2, env: { CODEX_API_KEY: "sk-test-0123456789" } });
    expect(paid.answer.env.CODEX_HOME).toContain(`/run/${paid.id}/`);
    const after = await turn("carl", {}, { threadId: before.threadId });
    expect(after.answer.turns).toBe(3);
    expect(after.answer.env.CODEX_API_KEY).toBeUndefined();
    expect(existsSync(path.join(data, "run", paid.id))).toBe(false);
    expect(readFileSync(path.join(data, "jobs", `${paid.id}.json`), "utf8")).not.toContain("sk-test-0123456789\",\"");
    expect((await turn("nobody", {}, { apiKey: "sk-test-0123456789" })).state).toBe("done");
    expect((await turn("nobody", {})).state).toBe("signed_out");
  });

  test("that search the web get an empty folder and no commands, and their thread never gets files", async () => {
    const research = await turn("carl", { read: ["."] }, { search: true });
    expect(research.answer.folder).toEqual(["AGENTS.md"]);
    expect(research.answer.args.join(" ")).toMatch(/--sandbox read-only .*web_search="live".*--disable shell_tool --disable view_image/);
    expect((await turn("carl", {}, { search: true, threadId: research.threadId })).threadId).toBe(research.threadId);
    expect((await turn("carl", {}, { write: true, threadId: research.threadId })).threadId).not.toBe(research.threadId);
  });

  test("report limits, sign-outs and other failures in plain words", async () => {
    const fail = (text: string, more = {}) => turn("dora", { fail: text }, more);
    const day = new Date(Date.now() + 2 * 86_400_000), month = day.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
    expect(await fail(`You’ve hit your usage limit. Try again at ${month} ${day.getUTCDate()}th, ${day.getUTCFullYear()} 3:45 PM.`)).toMatchObject({ state: "limited", limitedUntil: `${day.toISOString().slice(0, 10)}T15:45:00.000Z` });
    const byWindow = Date.parse((await fail("You've hit your usage limit.")).limitedUntil!) - Date.now();
    expect(byWindow / 3_600_000).toBeCloseTo(2, 1);
    expect(await fail("unexpected status 401 Unauthorized: token expired")).toMatchObject({ state: "signed_out", error: "Codex is signed out. Connect ChatGPT again." });
    expect(await fail('{"detail":"This model is not available. sk-abc123 is hidden"}')).toMatchObject({ state: "failed", error: "This model is not available. [hidden] is hidden" });
    expect(await fail("You exceeded your current quota", { apiKey: "sk-test-0123456789" })).toMatchObject({ state: "failed", error: "The OpenAI API key has no credit left or has reached its limit." });
    expect(await turn("dora", { output: "not json" })).toMatchObject({ state: "failed", error: "Codex gave an answer the app could not read." });
  });

  test("wait for each other per account, and leave no process behind when stopped", async () => {
    const running = await start("emil", { hang: true, children: 3 }), waiting = await start("emil", {});
    const other = await start("finn", {});
    const seen = await until(running.id, (job) => Boolean(job.activity?.startsWith("Searching")));
    expect(seen).toMatchObject({ state: "running", activity: "Searching the web for “swiss trains”", threadId: expect.any(String) });
    expect((await until(other.id)).state).toBe("done");
    expect((await codex.job(waiting.id)).state).toBe("queued");
    expect(marked(running.id).length).toBeGreaterThanOrEqual(4);
    expect(await codex.cancelJob(running.id)).toMatchObject({ state: "cancelled", error: null });
    expect(marked(running.id)).toEqual([]);
    expect((await until(waiting.id)).state).toBe("done");
    expect((await codex.cancelJob(waiting.id)).state).toBe("done");
  });

  test("are stopped when they take too long, even when they do not listen", async () => {
    const job = await turn("finn", { hang: true, stubborn: true, children: 2 }, { timeoutSeconds: 1 });
    expect(job).toMatchObject({ state: "failed", error: "Codex did not finish within a minute and was stopped." });
    expect(marked(job.id)).toEqual([]);
  });

  test("clean up a finished turn's own leftovers", async () => {
    const job = await turn("finn", { children: 2 });
    expect(job.state).toBe("done");
    expect(marked(job.id)).toEqual([]);
  });
});

describe.skipIf(!hasPack)("restarts and signing out", () => {
  test("signing out stops the account's turns", async () => {
    const running = await start("emil", { hang: true }), waiting = await start("emil", {});
    await until(running.id, (job) => Boolean(job.threadId));
    await codex.signOut("emil");
    expect([(await codex.job(running.id)).state, (await codex.job(waiting.id)).state]).toEqual(["cancelled", "cancelled"]);
  });

  test.each(["SIGTERM", "SIGKILL"] as const)("a turn cut off by %s has failed, keeps its thread and never starts again", async (signal) => {
    const running = await start("anna", { hang: true, children: 1 }), waiting = await start("anna", {});
    const { threadId } = await until(running.id, (job) => Boolean(job.threadId));
    await sleep(200);
    await stopService(signal);
    // A container ends together with its service. Here the leftovers are ours to stop.
    for (const pid of marked(running.id)) { expect(signal).toBe("SIGKILL"); process.kill(Number(pid), "SIGKILL"); }
    await startService();
    expect(await codex.job(running.id)).toMatchObject({ state: "failed", threadId, error: expect.stringContaining("restarted") });
    expect((await codex.job(waiting.id)).state).toBe("failed");
    expect((await start("anna", {}, {}, running.id)).state).toBe("failed");
    expect((await turn("anna", {}, { threadId })).answer.turns).toBe(2);
  });

  test("nothing secret is in the log", () => {
    expect(log).not.toMatch(/SECR-|auth\.openai|leak-|sk-test|test-codex-token|secret-user/);
    expect(log.split("\n").filter(Boolean).every((line) => line === "The Codex service is listening.")).toBe(true);
  });
});

describe.skipIf(!hasPack || !landlock)("with Landlock", () => {
  test("a turn reaches its own episode and account, nothing else", async () => {
    await stopService();
    await startService({ CODEX_SANDBOX: "landlock" });
    const at = (...parts: string[]) => path.join(data, ...parts), episode = at("projects/video/episodes/video");
    const read = [at("accounts/bert"), at("accounts/bert/auth.json"), at("jobs"), at("projects"), root, `/proc/${service.pid}/environ`, at("projects/video/AGENTS.md"), at("projects/video/skills/sz-visual/CATALOG.md")];
    const write = [path.join(episode, "new.js"), at("projects/video/AGENTS.md"), at("projects/video/engine/main.js"), at("accounts/bert/x"), at("jobs/x.json")];
    const job = await turn("anna", { read, write }, { write: true });
    expect(job.answer.read).toEqual(["EACCES", "EACCES", "EACCES", "EACCES", "EACCES", "EACCES", "ok", "ok"]);
    expect(job.answer.write).toEqual(["ok", "EACCES", "EACCES", "EACCES", "EACCES"]);
    expect((await turn("anna", { write: [write[0]!] })).answer.write).toEqual(["EACCES"]);
    const research = await turn("anna", { read: read.slice(-2), write: [write[0]!] }, { search: true });
    expect(research.answer.read).toEqual(["EACCES", "EACCES"]);
    expect(research.answer.write).toEqual(["EACCES"]);
  });

  test("a sandbox that does not start means no turn", async () => {
    await stopService();
    await startService({ CODEX_SANDBOX: "landlock", CODEX_SETPRIV: "/bin/false" });
    expect(await turn("anna", {})).toMatchObject({ state: "failed", error: expect.stringContaining("CODEX_SANDBOX") });
  });
});
