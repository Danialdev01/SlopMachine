// Everything about starting and stopping the Codex command-line program.
import { type ChildProcess, execFile, spawn, type SpawnOptions } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { stripVTControlCharacters } from "node:util";

export const DATA = path.resolve(process.env.CODEX_DATA || "/data");
export const PACK = path.join(DATA, "pack");
export const BIN = process.env.CODEX_BIN || "codex";
const SETPRIV = process.env.CODEX_SETPRIV || "setpriv";

/**
 * How Codex's own commands are held back:
 * - `cli`: the CLI's sandbox (bubblewrap). Needs user namespaces, which ordinary Docker containers do not allow.
 * - `landlock`: the whole CLI runs under Landlock file rules, set with setpriv. Works in ordinary containers.
 * - `danger-full-access`: nothing but the container.
 */
export type Sandbox = "cli" | "landlock" | "danger-full-access";
export const SANDBOX = (process.env.CODEX_SANDBOX || "cli") as Sandbox;
if (!["cli", "landlock", "danger-full-access"].includes(SANDBOX)) throw new Error("CODEX_SANDBOX must be cli, landlock or danger-full-access.");

export const accountHome = (account: string) => path.join(DATA, "accounts", account);

const CONFIG = `# Written by the app before every start.
cli_auth_credentials_store = "file"
approval_policy = "never"
check_for_update_on_startup = false

[analytics]
enabled = false

[history]
persistence = "none"

[agents]
enabled = false

[skills.bundled]
enabled = false

[features]
apps = false
daemon_auto_start = false
goals = false
hooks = false
image_generation = false
plugins = false
remote_plugin = false

[shell_environment_policy]
inherit = "core"
`;

/** A private folder for one sign-in. Settings are rewritten each time, so a turn cannot leave instructions behind for the next one. */
export async function prepareHome(home: string) {
  await mkdir(home, { recursive: true, mode: 0o700 });
  for (const name of ["config.toml", "AGENTS.md", "AGENTS.override.md", "rules", "skills", "prompts", "hooks.json"]) await rm(path.join(home, name), { recursive: true, force: true });
  await writeFile(path.join(home, "config.toml"), CONFIG, { mode: 0o600 });
}

/** An allowlist: nothing else of the service's environment reaches the CLI. */
export function cliEnv(home: string, extra: Record<string, string> = {}): Record<string, string> {
  return { PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin", LANG: "C.UTF-8", TZ: "UTC", TERM: "dumb", CI: "1", HOME: home, CODEX_HOME: home, ...extra };
}

const READ = "read-file,read-dir,execute";
const WRITE = `${READ},write-file,truncate,make-reg,make-dir,remove-file,remove-dir,refer,make-sock,make-fifo`;
export type Access = { read: string[]; write: string[]; home: string[]; files: string[] };

/** Puts Landlock rules around a command. Paths that are not listed cannot be read, not even other accounts' sign-ins. */
export function confine(command: string[], access: Access): string[] {
  const cli = path.isAbsolute(BIN) ? path.dirname(path.dirname(realpathSync(BIN))) : "/usr";
  const system = ["/usr", "/bin", "/sbin", "/lib", "/lib64", "/etc", "/proc/sys", "/sys/fs/cgroup", cli, path.dirname(path.dirname(process.execPath))];
  // Not all of /proc: a command could read the API key in the environment of the Codex process there.
  const facts = ["cpuinfo", "meminfo", "stat", "loadavg", "uptime", "version", "filesystems"].map((name) => `/proc/${name}`);
  const rules = (rights: string, paths: string[]) => paths.filter((p) => existsSync(p)).flatMap((p) => ["--landlock-rule", `path-beneath:${rights}:${p}`]);
  return [SETPRIV, "--no-new-privs", "--landlock-access", "fs",
    ...rules(READ, [...system, ...access.read]), ...rules("read-file,read-dir,write-file", ["/dev"]),
    ...rules(WRITE, access.write), ...rules(`${WRITE},make-sym`, access.home), ...rules("read-file", [...facts, ...access.files]),
    ...command];
}

/** Runs a short command and never throws. `text` is stdout and stderr without colours. */
export function run(command: string[], options: { env: Record<string, string>; cwd?: string; seconds?: number }): Promise<{ ok: boolean; text: string }> {
  return new Promise((resolve) => {
    execFile(command[0]!, command.slice(1), { env: options.env, cwd: options.cwd, timeout: (options.seconds ?? 15) * 1000, killSignal: "SIGKILL", maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => resolve({ ok: !error, text: stripVTControlCharacters(`${stdout}\n${stderr}`) }));
  });
}

/** Starts a process in its own group, so that it can be stopped with its children. */
export const start = (command: string[], options: SpawnOptions) => spawn(command[0]!, command.slice(1), { ...options, detached: true });

export function signalGroup(child: ChildProcess, signal: NodeJS.Signals) {
  if (!child.pid) return;
  try { process.kill(-child.pid, signal); } catch { /* already gone */ }
}

const exited = (child: ChildProcess) => child.exitCode !== null || child.signalCode !== null || !child.pid;
/** Asks first, then insists. */
export async function stopGroup(child: ChildProcess) {
  for (const [signal, wait] of [["SIGINT", 4000], ["SIGTERM", 2000], ["SIGKILL", 1000]] as const) {
    if (exited(child)) break;
    signalGroup(child, signal);
    for (let waited = 0; waited < wait && !exited(child); waited += 50) await sleep(50);
  }
  signalGroup(child, "SIGKILL");
}

export const JOB_MARK = "SLOPMACHINE_JOB";
/** Codex gives its commands their own process groups, so what a turn leaves behind is found by a mark in its environment. */
export async function sweep(job: string) {
  const mark = `${JOB_MARK}=${job}`;
  for (let round = 0; round < 20; round++) {
    let found = 0;
    for (const pid of readdirSync("/proc").filter((name) => /^\d+$/.test(name))) {
      try {
        if (!readFileSync(`/proc/${pid}/environ`, "latin1").split("\0").includes(mark) || /^\d+ \(.*\) Z/s.test(readFileSync(`/proc/${pid}/stat`, "latin1"))) continue;
        process.kill(Number(pid), "SIGKILL");
        found++;
      } catch { /* gone, or not ours */ }
    }
    if (!found) return;
    await sleep(25);
  }
}

let version: Promise<string> | undefined;
export const cliVersion = () => version ??= run([BIN, "--version"], { env: cliEnv(path.join(DATA, "probe")) }).then((r) => {
  const found = r.ok ? /\d+\.\d+\.\d+[\w.-]*/.exec(r.text)?.[0] : undefined;
  if (!found) version = undefined;
  return found ?? "";
});

let sandbox: Promise<boolean> | undefined;
/** Whether the chosen sandbox starts on this server. */
export const sandboxWorks = () => sandbox ??= (async () => {
  if (SANDBOX === "danger-full-access") return true;
  const home = path.join(DATA, "probe");
  await prepareHome(home);
  const command = SANDBOX === "cli" ? [BIN, "sandbox", "--", "true"] : confine(["true"], { read: [], write: [], home: [home], files: [] });
  return (await run(command, { env: cliEnv(home), cwd: home })).ok;
})();
