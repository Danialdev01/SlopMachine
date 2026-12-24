import { sql } from "drizzle-orm";
import { createRequestHandler, type ServerBuild } from "react-router";
import { auth } from "../server/auth.ts";
import { db } from "../server/db/index.ts";
import { workerStatus, type Quality } from "../server/db/schema.ts";

// @ts-ignore: made by the build in tests/setup.ts
const build = (await import("../build/server/index.js")) as unknown as ServerBuild;
const handler = createRequestHandler(build, "production");
export const ORIGIN = "http://app.test";

/** A tiny browser: keeps cookies and sends form posts the way a page does. */
export class Browser {
  cookies = new Map<string, string>();
  constructor(readonly ip = "10.0.0.1") {}
  async go(path: string, init: { form?: Record<string, string>; origin?: string | null; headers?: Record<string, string>; method?: string } = {}) {
    const headers = new Headers({ cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "), "x-forwarded-for": this.ip, host: "app.test", ...init.headers });
    if (init.form && init.origin !== null) headers.set("origin", init.origin ?? ORIGIN);
    const response = await handler(new Request(ORIGIN + path, { method: init.method ?? (init.form ? "POST" : "GET"), headers, body: init.form && new URLSearchParams(init.form) }));
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
      if (/max-age=0/i.test(cookie)) this.cookies.delete(name!); else this.cookies.set(name!, value!);
    }
    return response;
  }
  signIn(email: string, password: string) { return this.go("/sign-in", { form: { email, password } }); }
}

export const PASSWORD = "correct horse battery";
export async function person(email: string, role: "admin" | "user", { temporary = false } = {}) {
  const { user } = await auth.api.createUser({ body: { name: email.split("@")[0]!, email, password: PASSWORD, role } });
  if (!temporary) await db.execute(sql`update "user" set must_change_password = false where id = ${user.id}`);
  const browser = new Browser();
  await browser.signIn(email, PASSWORD);
  return { id: user.id, browser, person: { id: user.id, name: user.name, email, isAdmin: role === "admin" } };
}

export const clean = () => db.execute(sql`truncate "user", session, account, sign_in_failure, render, render_part, cost, setting, worker_status cascade`);
export async function workerOnline(qualities: Quality[] = ["preview"], problem: string | null = null) {
  const values = { seenAt: new Date(), qualities, problem };
  await db.insert(workerStatus).values({ id: "main", ...values }).onConflictDoUpdate({ target: workerStatus.id, set: values });
}
