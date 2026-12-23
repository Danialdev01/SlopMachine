import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { PG_PORT, testEnv } from "./env.ts";

/** Starts a throwaway PostgreSQL, applies the real migrations and builds the app once. */
export default function setup() {
  const bin = process.env.PG_BIN ?? [18, 17, 16, 15].map((v) => `/usr/lib/postgresql/${v}/bin`).find((dir) => existsSync(path.join(dir, "initdb")));
  if (!bin) throw new Error("PostgreSQL server tools not found. Set PG_BIN to the folder that holds initdb.");
  const dir = mkdtempSync("/tmp/slopmachine-pg-");
  const run = (name: string, ...args: string[]) => execFileSync(path.join(bin, name), args, { stdio: "ignore" });
  run("initdb", "-D", dir, "-U", "test", "--auth=trust");
  run("pg_ctl", "-D", dir, "-w", "-l", path.join(dir, "log"), "-o", `-p ${PG_PORT} -c listen_addresses=127.0.0.1 -k ${dir}`, "start");
  const stop = () => { try { run("pg_ctl", "-D", dir, "-m", "immediate", "stop"); } finally { rmSync(dir, { recursive: true, force: true }); } };
  try {
    run("createdb", "-h", "127.0.0.1", "-p", String(PG_PORT), "-U", "test", "slopmachine_test");
    const env = { ...process.env, ...testEnv };
    execFileSync("node", ["--import", "tsx", "server/db/migrate.ts"], { env, stdio: "inherit" });
    if (!process.env.TEST_SKIP_BUILD) execFileSync("npm", ["run", "build"], { env: { ...env, NODE_ENV: "production" }, stdio: ["ignore", "ignore", "inherit"] });
  } catch (error) { stop(); throw error; }
  return stop;
}
