// ChatGPT sign-ins. The CLI signs in, stores and renews them; this file only starts it and asks it.
import type { ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { stripVTControlCharacters } from "node:util";
import { accountHome, BIN, cliEnv, prepareHome, run, start, stopGroup } from "./cli.ts";

export type Limit = { name: string; usedPercent: number; resetsAt: string | null };
export type LoginStatus = { state: "none" | "waiting" | "done" | "expired" | "failed"; url: string | null; code: string | null; expiresAt: string | null; error: string | null };
type Login = { status: LoginStatus; child: ChildProcess; ended: Promise<void> };

const LOGIN_SECONDS = Number(process.env.CODEX_LOGIN_SECONDS || 600);
const NONE: LoginStatus = { state: "none", url: null, code: null, expiresAt: null, error: null };
const logins = new Map<string, Login>();
const limits = new Map<string, { at: number; value: Limit[] }>();

/** Asks the CLI. The credential file is never opened here. */
export async function signedIn(account: string): Promise<boolean> {
  const home = accountHome(account);
  if (!existsSync(home)) return false;
  const { ok, text } = await run([BIN, "login", "status"], { env: cliEnv(home) });
  return ok && /logged in/i.test(text) && !/not logged in|api key/i.test(text);
}

/** Reads the plan's limits without a model turn. Any problem gives an empty list. */
export async function readLimits(account: string, busy: boolean, fresh = false): Promise<Limit[]> {
  const cached = limits.get(account);
  // While a turn runs, a second process must not renew the same sign-in.
  if (cached && !fresh && (busy || Date.now() - cached.at < 60_000)) return cached.value;
  if (busy) return [];
  const value = await askLimits(accountHome(account)).catch(() => []);
  limits.set(account, { at: Date.now(), value });
  return value;
}

type Window = { usedPercent?: unknown; windowDurationMins?: unknown; resetsAt?: unknown } | null | undefined;
type Snapshot = { limitId?: unknown; limitName?: unknown; primary?: Window; secondary?: Window };

async function askLimits(home: string): Promise<Limit[]> {
  const child = start([BIN, "app-server"], { env: cliEnv(home), cwd: home, stdio: ["pipe", "pipe", "ignore"] });
  const send = (message: object) => child.stdin!.write(JSON.stringify(message) + "\n");
  try {
    const result = await new Promise<{ rateLimits?: Snapshot; rateLimitsByLimitId?: Record<string, Snapshot> | null }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), 15_000);
      child.once("error", reject).once("exit", () => { clearTimeout(timer); reject(new Error("exit")); });
      child.stdin!.on("error", () => {});
      let text = "";
      child.stdout!.setEncoding("utf8").on("data", (chunk: string) => {
        const lines = (text += chunk).split("\n");
        text = lines.pop()!;
        for (const line of lines) {
          let message: { id?: unknown; result?: object };
          try { message = JSON.parse(line) as typeof message; } catch { continue; }
          if (message.id === 1) { send({ method: "initialized" }); send({ id: 2, method: "account/rateLimits/read" }); }
          if (message.id === 2) { clearTimeout(timer); if (message.result) resolve(message.result); else reject(new Error("refused")); }
        }
      });
      send({ id: 1, method: "initialize", params: { clientInfo: { name: "slopmachine", title: null, version: "1" }, capabilities: null } });
    });
    const snapshots = Object.values(result.rateLimitsByLimitId ?? {});
    return (snapshots.length ? snapshots : result.rateLimits ? [result.rateLimits] : []).flatMap((snapshot) => [snapshot.primary, snapshot.secondary].flatMap((window) => {
      if (typeof window?.usedPercent !== "number") return [];
      const minutes = Number(window.windowDurationMins) || 0;
      const span = minutes >= 7 * 1440 ? "Weekly limit" : minutes >= 1440 ? `${Math.round(minutes / 1440)}-day limit` : minutes ? `${Math.round(minutes / 60)}-hour limit` : "Limit";
      const name = typeof snapshot.limitName === "string" && snapshot.limitId !== "codex" ? `${snapshot.limitName}: ${span}` : span;
      return [{ name, usedPercent: window.usedPercent, resetsAt: typeof window.resetsAt === "number" ? new Date(window.resetsAt * 1000).toISOString() : null }];
    }));
  } finally { void stopGroup(child); }
}

export const loginStatus = (account: string): LoginStatus => logins.get(account)?.status ?? NONE;

/** Finds the link and the code in what the CLI printed. Only links to OpenAI's own sites count. */
export function parseLogin(output: string): { url: string | null; code: string | null } {
  const text = stripVTControlCharacters(output).replace(/\r/g, "");
  const lines = text.slice(0, text.lastIndexOf("\n") + 1);
  const url = [...lines.matchAll(/https:\/\/[^\s<>"'`]+/g)].map((match) => match[0]).find((link) => {
    try {
      const { hostname, username, password, port } = new URL(link);
      return !username && !password && !port && /(^|\.)(openai|chatgpt)\.com$/.test(hostname);
    } catch { return false; }
  }) ?? null;
  const code = /\bcode\b[\s\S]*?^[ \t]*([A-Z0-9]{3,8}(?:-[A-Z0-9]{3,8}){1,3}|[A-Z0-9]{6,12})[ \t]*$/m.exec(lines)?.[1] ?? null;
  return { url, code };
}

/** The link usually arrives within a second. Later it is read with GET. */
async function withLink(status: LoginStatus) {
  for (let waited = 0; waited < 15_000 && status.state === "waiting" && !(status.url && status.code); waited += 50) await sleep(50);
  return status;
}

/** Starts a device sign-in, or returns the one that is already waiting. */
export async function startLogin(account: string): Promise<LoginStatus> {
  const running = logins.get(account);
  if (running?.status.state === "waiting") return withLink(running.status);
  const home = accountHome(account);
  await prepareHome(home);
  const again = logins.get(account);
  if (again?.status.state === "waiting") return withLink(again.status);

  const child = start([BIN, "login", "--device-auth"], { env: cliEnv(home), cwd: home, stdio: ["ignore", "pipe", "pipe"] });
  const status: LoginStatus = { ...NONE, state: "waiting", expiresAt: new Date(Date.now() + LOGIN_SECONDS * 1000).toISOString() };
  const finish = (state: "done" | "expired" | "failed", error: string | null = null) => {
    if (status.state === "waiting") Object.assign(status, { state, error, url: null, code: null, expiresAt: null });
  };
  let output = "";
  const read = (chunk: Buffer) => {
    output = (output + chunk.toString("utf8")).slice(-16_384);
    if (status.state === "waiting" && !(status.url && status.code)) Object.assign(status, parseLogin(output));
  };
  child.stdout!.on("data", read);
  child.stderr!.on("data", read);
  const timer = setTimeout(() => { finish("expired", "The sign-in was not finished in time. Start again for a new code."); void stopGroup(child); }, LOGIN_SECONDS * 1000);
  const ended = new Promise<void>((resolve) => {
    child.once("error", () => { finish("failed", "Codex is not installed on this server."); resolve(); });
    child.once("close", (exit) => void (async () => {
      const ok = exit === 0 && status.state === "waiting" && await signedIn(account);
      if (ok) limits.delete(account);
      if (ok) finish("done");
      else finish("failed", /device code[^\n]*(disabled|not enabled)|enable device/i.test(output)
        ? "Turn on device code sign-in in ChatGPT's security settings, then try again." : "The sign-in did not finish. Start again for a new code.");
      output = "";
      resolve();
    })());
  }).finally(() => clearTimeout(timer));
  logins.set(account, { status, child, ended });
  return withLink(status);
}

export async function cancelLogin(account: string) {
  const login = logins.get(account);
  if (!login) return;
  logins.delete(account);
  await stopGroup(login.child);
  await login.ended;
}
export const cancelLogins = () => Promise.all([...logins.keys()].map(cancelLogin));

/** The caller has already stopped the account's jobs. */
export async function signOut(account: string) {
  await cancelLogin(account);
  const home = accountHome(account);
  if (existsSync(home)) await run([BIN, "logout"], { env: cliEnv(home) });
  await rm(home, { recursive: true, force: true });
  limits.delete(account);
}
