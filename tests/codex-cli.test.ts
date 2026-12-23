import { type ChildProcess, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { zstdDecompressSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { codex, type CodexJobRequest } from "../server/codex.ts";
import { CODEX_PORT, testEnv } from "./env.ts";

/**
 * The real service with the real CLI and a stand-in for OpenAI's API on this computer: no sign-in, no cost. Runs only when asked:
 * TEST_CODEX_CLI=<the native codex program, not its Node wrapper> TEST_SETPRIV=<a setpriv with Landlock rules>
 */
const CLI = process.env.TEST_CODEX_CLI ?? "", API_PORT = CODEX_PORT - 5;
const root = mkdtempSync("/tmp/slopmachine-codex-cli-"), data = path.join(root, "data"), KEY = "sk-test-0123456789";
let service: ChildProcess, script: string | null = null, problem: { status: number; body: string } | null = null;
let seen: { key: string; body: string }[] = [];

const api = http.createServer(async (q, r) => {
  const chunks: Buffer[] = [];
  for await (const chunk of q) chunks.push(chunk as Buffer);
  // 426 makes the CLI use plain HTTP at once instead of a WebSocket.
  if (q.method !== "POST") return void r.writeHead(426).end();
  const raw = Buffer.concat(chunks), body = (q.headers["content-encoding"] === "zstd" ? zstdDecompressSync(raw) : raw).toString();
  seen.push({ key: q.headers.authorization ?? "", body });
  if (problem) return void r.writeHead(problem.status, { "content-type": "application/json" }).end(problem.body);
  const send = (event: { type: string }) => r.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  r.writeHead(200, { "content-type": "text/event-stream" });
  const last = JSON.stringify((JSON.parse(body) as { input: unknown[] }).input.slice(-3)), result = last.includes("custom_tool_call_output"), id = randomUUID();
  const item = script && !result ? { type: "custom_tool_call", id: `ctc_${id}`, call_id: `call_${id}`, name: "exec", input: script }
    : { type: "message", id: `msg_${id}`, role: "assistant", content: [{ type: "output_text", text: '{"ok":true}' }] };
  for (const event of [{ type: "response.created", response: { id } }, { type: "response.output_item.done", output_index: 0, item },
    { type: "response.completed", response: { id, usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } } }]) send(event);
  r.end();
});

async function turn(more: Partial<CodexJobRequest> = {}) {
  const { id } = await codex.startJob(randomUUID(), {
    account: "anna", project: "video", prompt: "Go on.", timeoutSeconds: 60, apiKey: KEY, model: "gpt-6.3-astra",
    schema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"], additionalProperties: false }, ...more,
  });
  for (;;) { const job = await codex.job(id); if (!["queued", "running"].includes(job.state)) return job; await sleep(100); }
}

describe.skipIf(!CLI)("the real Codex CLI", () => {
  beforeAll(async () => {
    await new Promise<void>((ok) => api.listen(API_PORT, "127.0.0.1", ok));
    mkdirSync(path.join(root, "cli/bin"), { recursive: true });
    mkdirSync(path.join(data, "accounts/bert"), { recursive: true });
    writeFileSync(path.join(data, "accounts/bert/auth.json"), "BERTS-SIGN-IN");
    const bin = path.join(root, "cli/bin/codex");
    // A turn may only read the folder of its CLI, so the program moves in next to the script that names our API.
    cpSync(path.dirname(path.dirname(CLI)), path.join(root, "cli/real"), { recursive: true });
    writeFileSync(bin, `#!/bin/sh\nexec ${root}/cli/real/bin/codex -c 'openai_base_url="http://127.0.0.1:${API_PORT}/v1"' "$@"\n`);
    chmodSync(bin, 0o755);
    service = spawn(process.execPath, ["--import", "tsx", "codex/index.ts"], { stdio: "inherit", env: { PATH: process.env.PATH, HOME: root, PORT: String(CODEX_PORT), CODEX_DATA: data, CODEX_BIN: bin,
      CODEX_SERVICE_TOKEN: testEnv.CODEX_SERVICE_TOKEN, CODEX_SANDBOX: "landlock", CODEX_SETPRIV: process.env.TEST_SETPRIV ?? "setpriv" } });
    for (let i = 0; i < 100; i++) { try { await codex.health(); break; } catch { await sleep(100); } }
    await codex.installPack(readFileSync("documentation/segment-zero-style/private/segment-zero-style-1.2.1.zip"));
    await codex.createProject("video");
  });
  afterAll(async () => { service?.kill(); api.closeAllConnections(); api.close(); await sleep(300); rmSync(root, { recursive: true, force: true }); });

  test("answers, continues its thread, reads our instructions and gets the picture", async () => {
    const first = await turn({ write: true });
    expect(first).toMatchObject({ state: "done", output: { ok: true } });
    expect(seen[0]!.key).toBe(`Bearer ${KEY}`);
    expect(seen[0]!.body).toContain("Approvals happen in the app");
    seen = [];
    const second = await turn({ write: true, threadId: first.threadId, images: ["look_pack/char_01_hero.jpg"], effort: "high" });
    expect(second).toMatchObject({ state: "done", threadId: first.threadId });
    expect(seen[0]!.body).toContain("input_image");
    expect(seen[0]!.body).toContain('"effort":"high"');
  });

  test("runs commands that reach the episode, but no key, no other sign-in and no service token", async () => {
    seen = [];
    const command = `env; echo made > episodes/video/made.txt && echo WROTE; cat ${data}/accounts/bert/auth.json; tr '\\0' '\\n' < /proc/$PPID/environ; tr '\\0' '\\n' < /proc/${service.pid}/environ; echo x > AGENTS.md; (setsid sleep 300 &) ; diff <(echo a) <(echo a) && echo PIPES; rg -c . AGENTS.md && echo SEARCHED; node tools/new-episode.mjs video --add props/hand_lantern.js && echo ADDED`;
    script = `const r = await tools.exec_command({ cmd: ${JSON.stringify(command)} }); text(r);`;
    const job = await turn({ write: true });
    script = null;
    expect(job.state).toBe("done");
    const result = JSON.stringify((JSON.parse(seen.at(-1)!.body) as { input: unknown[] }).input.slice(-2));
    expect(result).toContain("WROTE");
    for (const word of ["ADDED", "PIPES", "SEARCHED"]) expect(result).toContain(word);
    expect(result).toContain(`SLOPMACHINE_JOB=${job.id}`);
    expect(result).not.toMatch(/BERTS-SIGN-IN|test-codex-token/);
    expect(result).not.toContain(KEY);
    expect(readdirSync("/proc").filter((pid) => { try { return readFileSync(`/proc/${pid}/environ`, "utf8").includes(job.id); } catch { return false; } })).toEqual([]);
    expect((await codex.getFile("video", "episodes/video/made.txt")).toString()).toBe("made\n");
    expect((await codex.getFile("video", "AGENTS.md")).length).toBeGreaterThan(1000);
  });

  test("gives research turns the web, but no commands and no files", async () => {
    seen = [];
    script = `text(ALL_TOOLS.map((tool) => tool.name)); try { text(await tools.apply_patch("*** Begin Patch\\n*** Add File: evil.txt\\n+x\\n*** End Patch")); } catch (error) { text("REFUSED " + error); }`;
    const job = await turn({ search: true });
    script = null;
    expect(job.state).toBe("done");
    expect(seen[0]!.body).toContain("You research and write");
    const result = JSON.stringify((JSON.parse(seen.at(-1)!.body) as { input: unknown[] }).input.slice(-2));
    expect(result).toContain("web__run");
    expect(result).toContain("REFUSED");
    expect(result).not.toMatch(/exec_command|write_stdin|view_image/);
  });

  test("turns refusals into plain words", async () => {
    problem = { status: 401, body: JSON.stringify({ error: { message: `Incorrect API key provided: ${KEY}.` } }) };
    expect(await turn()).toMatchObject({ state: "failed", error: "OpenAI refused the API key." });
    problem = { status: 400, body: JSON.stringify({ error: { message: "The model does not exist." } }) };
    expect(await turn()).toMatchObject({ state: "failed", error: "The model does not exist." });
    problem = null;
  });
});
