import { spawn } from "node:child_process";
import { beforeEach, expect, test } from "vitest";
import { testEnv } from "./env.ts";
import { clean, PASSWORD, person } from "./helpers.ts";

beforeEach(clean);

test("forms and secure cookies work behind an HTTPS proxy", async () => {
  await person("ana@example.com", "user");
  const port = 55437;
  const web = spawn("node_modules/.bin/react-router-serve", ["./build/server/index.js"], { env: { ...process.env, ...testEnv, NODE_ENV: "production", APP_URL: "https://studio.test", PORT: String(port) }, stdio: "ignore" });
  const url = `http://127.0.0.1:${port}`;
  try {
    for (let i = 0; i < 60 && !(await fetch(url + "/healthz").catch(() => null))?.ok; i++) await new Promise((ok) => setTimeout(ok, 250));
    const signIn = (origin: string) => fetch(url + "/sign-in", { method: "POST", redirect: "manual", body: new URLSearchParams({ email: "ana@example.com", password: PASSWORD }), headers: { origin, "x-forwarded-proto": "https", "x-forwarded-host": "studio.test", "x-forwarded-for": "203.0.113.5" } });
    const good = await signIn("https://studio.test");
    expect(good.status).toBe(302);
    expect(good.headers.get("set-cookie")).toMatch(/^__Secure-.*HttpOnly.*Secure.*SameSite=Lax/i);
    expect((await signIn("https://evil.example")).status).toBe(403);
    const page = await fetch(url + "/sign-in");
    expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  } finally { web.kill(); }
});
