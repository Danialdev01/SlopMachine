import { eq } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";
import { auth } from "../server/auth.ts";
import { db } from "../server/db/index.ts";
import { user } from "../server/db/schema.ts";
import { Browser, clean, PASSWORD, person } from "./helpers.ts";

beforeEach(clean);
const place = (r: Response) => [r.status, r.headers.get("location")];

test("private pages send visitors to sign-in", async () => {
  const b = new Browser();
  expect(place(await b.go("/"))).toEqual([302, "/sign-in"]);
  expect(place(await b.go("/people"))).toEqual([302, "/sign-in?next=%2Fpeople"]);
  expect(place(await b.go("/renders/0b8f3f0e-0000-4000-8000-000000000000/video"))[0]).toBe(302);
  expect((await b.go("/healthz")).status).toBe(200);
});

test("nobody can sign up", async () => {
  for (const path of ["/api/auth/sign-up/email", "/api/auth/admin/create-user", "/sign-up"]) {
    expect((await new Browser().go(path, { form: { email: "x@example.com", password: PASSWORD, name: "x" } })).status).toBeGreaterThanOrEqual(400);
  }
  await expect(auth.api.signUpEmail({ body: { email: "x@example.com", password: PASSWORD, name: "x" } })).rejects.toThrow();
  expect(await db.select().from(user)).toHaveLength(0);
});

test("sign in, use the app, sign out", async () => {
  const { browser } = await person("ana@example.com", "user");
  expect((await browser.go("/")).status).toBe(200);
  const old = new Map(browser.cookies);
  expect(place(await browser.go("/sign-out", { form: {} }))).toEqual([302, "/sign-in"]);
  browser.cookies = old;
  expect(place(await browser.go("/"))).toEqual([302, "/sign-in"]);
});

test("sign-in never redirects to another site", async () => {
  await person("ana@example.com", "user");
  for (const [next, to] of [["/people", "/people"], ["//evil.example", "/"], ["https://evil.example", "/"], ["/\\evil.example", "/"]]) {
    const r = await new Browser().go("/sign-in?next=" + encodeURIComponent(next!), { form: { email: "ana@example.com", password: PASSWORD } });
    expect(place(r)).toEqual([302, to]);
  }
});

test("five wrong passwords pause that person on that network only", async () => {
  await person("ana@example.com", "user");
  const b = new Browser("10.0.0.9");
  for (let i = 0; i < 5; i++) expect(await (await b.signIn("ana@example.com", "wrong password")).text()).toContain("wrong, or the account is blocked");
  expect(await (await b.signIn("ana@example.com", PASSWORD)).text()).toContain("Too many attempts");
  expect(place(await new Browser("10.0.0.10").signIn("ana@example.com", PASSWORD))).toEqual([302, "/"]);
});

test("parallel guesses cannot pass the limit", async () => {
  await person("ana@example.com", "user");
  const pages = await Promise.all(Array.from({ length: 40 }, () => new Browser("10.0.0.9").signIn("ana@example.com", "wrong password").then((r) => r.text())));
  expect(pages.some((p) => p.includes("Too many attempts")) || (await (await new Browser("10.0.0.9").signIn("ana@example.com", PASSWORD)).text()).includes("Too many attempts")).toBe(true);
});

test("a temporary password must be changed first", async () => {
  const { browser, id } = await person("new@example.com", "admin", { temporary: true });
  expect(place(await browser.go("/"))).toEqual([302, "/account"]);
  expect(place(await browser.go("/people", { form: { intent: "add", name: "x", email: "x@example.com" } }))).toEqual([302, "/account"]);
  const other = new Browser();
  await other.signIn("new@example.com", PASSWORD);
  const change = (form: Record<string, string>) => browser.go("/account", { form });
  expect((await change({ current: PASSWORD, next: "short", again: "short" })).status).toBe(400);
  expect((await change({ current: PASSWORD, next: PASSWORD, again: PASSWORD })).status).toBe(400);
  expect((await change({ current: "not my password", next: "a brand new password", again: "a brand new password" })).status).toBe(400);
  expect((await db.select().from(user).where(eq(user.id, id)))[0]!.mustChangePassword).toBe(true);
  expect(place(await change({ current: PASSWORD, next: "a brand new password", again: "a brand new password" }))).toEqual([302, "/"]);
  expect((await browser.go("/")).status).toBe(200);
  expect(place(await other.go("/"))).toEqual([302, "/sign-in"]);
});

test("an admin adds, resets, blocks and unblocks people", async () => {
  const { browser: boss, id: bossId } = await person("boss@example.com", "admin");
  const post = async (form: Record<string, string>) => (await boss.go("/people", { form })).text();
  const secret = (html: string) => /<code>([a-z0-9-]{23})<\/code>/.exec(html)![1]!;
  const first = secret(await post({ intent: "add", name: "Bo", email: "Bo@Example.com", role: "user" }));
  const bo = new Browser("10.0.0.2");
  expect(place(await bo.signIn("bo@example.com", first))).toEqual([302, "/"]);
  const id = (await db.select().from(user).where(eq(user.email, "bo@example.com")))[0]!.id;
  expect(await post({ intent: "add", name: "Bo", email: "bo@example.com" })).toContain("already has an account");

  const second = secret(await post({ intent: "reset", id }));
  expect(place(await bo.go("/account"))[0]).toBe(302);
  expect((await bo.signIn("bo@example.com", first)).status).toBe(400);
  expect(place(await bo.signIn("bo@example.com", second))).toEqual([302, "/"]);

  await post({ intent: "block", id });
  expect(place(await bo.go("/account"))[0]).toBe(302);
  expect((await bo.signIn("bo@example.com", second)).status).toBe(400);
  await post({ intent: "unblock", id });
  expect(place(await bo.signIn("bo@example.com", second))).toEqual([302, "/"]);
  expect(await post({ intent: "block", id: bossId })).toContain("own account");
});

test("members cannot manage people, and other websites cannot post", async () => {
  const { browser: member } = await person("ana@example.com", "user");
  expect((await member.go("/people")).status).toBe(403);
  expect((await member.go("/people", { form: { intent: "add", name: "x", email: "x@example.com" } })).status).toBe(403);
  const { browser: boss } = await person("boss@example.com", "admin");
  for (const origin of ["https://evil.example", null]) {
    expect((await boss.go("/people", { form: { intent: "add", name: "x", email: "x@example.com" }, origin })).status).toBeGreaterThanOrEqual(400);
  }
  expect(await db.select().from(user)).toHaveLength(2);
});
