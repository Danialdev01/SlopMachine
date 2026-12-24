import { randomInt } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin } from "better-auth/plugins";
import { and, count, eq, gt, lt, or, sql } from "drizzle-orm";
import { data, redirect } from "react-router";
import { db } from "./db/index.ts";
import * as schema from "./db/schema.ts";
import { env } from "./env.ts";

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

/** Better Auth is used only from our own server code. Its web address is not mounted, so nothing else is reachable. */
export const auth = betterAuth({
  baseURL: env.APP_URL,
  secret: env.AUTH_SECRET ?? (process.env.NODE_ENV === "production" ? fail("AUTH_SECRET is required") : "local-development-only-secret-value"),
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: PASSWORD_MIN, maxPasswordLength: PASSWORD_MAX },
  session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
  user: { additionalFields: { mustChangePassword: { type: "boolean", input: false, defaultValue: true } } },
  advanced: { useSecureCookies: env.APP_URL.startsWith("https://"), cookiePrefix: "slopmachine" },
  plugins: [admin()],
  telemetry: { enabled: false },
});

function fail(message: string): never {
  throw new Error(message);
}

export type Person = { id: string; name: string; email: string; isAdmin: boolean };

/** Signed-in person, or a redirect to the right page. Call it in every private loader and action. */
export async function requireUser(request: Request, { allowTemporaryPassword = false } = {}): Promise<Person> {
  checkOrigin(request);
  const found = await auth.api.getSession({ headers: request.headers });
  if (!found) {
    const url = new URL(request.url);
    const next = request.method === "GET" && url.pathname !== "/" ? "?next=" + encodeURIComponent(url.pathname) : "";
    throw redirect("/sign-in" + next);
  }
  // Read the account itself, so a block or role change applies at once.
  const [row] = await db.select().from(schema.user).where(eq(schema.user.id, found.user.id));
  if (!row || row.banned) throw redirect("/sign-in");
  if (row.mustChangePassword && !allowTemporaryPassword) throw redirect("/account");
  return { id: row.id, name: row.name, email: row.email, isAdmin: row.role === "admin" };
}

export async function requireAdmin(request: Request) {
  const person = await requireUser(request);
  if (!person.isAdmin) throw data("Only an admin can do this.", { status: 403 });
  return person;
}

/** Refuses changes sent from another website. */
export function checkOrigin(request: Request) {
  if (request.method === "GET" || request.method === "HEAD") return;
  if (request.headers.get("origin") !== new URL(env.APP_URL).origin) throw data("This request came from another website.", { status: 403 });
}

const WINDOW = sql`now() - interval '15 minutes'`;

/** The proxy (Traefik on Dokploy) appends the real address last; earlier values can be faked. */
export const clientIp = (request: Request) => request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "direct";

export async function signIn(request: Request, email: string, password: string): Promise<{ headers: Headers } | { error: string }> {
  const f = schema.signInFailure, ip = clientIp(request);
  email = email.trim().toLowerCase();
  const recent = async (where: ReturnType<typeof and>) => (await db.select({ n: count() }).from(f).where(and(gt(f.at, WINDOW), where)))[0]!.n;
  if ((await recent(and(eq(f.email, email), eq(f.ip, ip)))) >= 5 || (await recent(eq(f.email, email))) >= 20 || (await recent(eq(f.ip, ip))) >= 30) {
    return { error: "Too many attempts. Wait 15 minutes, then try again." };
  }
  // Counted before checking, so parallel guesses cannot slip past the limit.
  const [attempt] = await db.insert(f).values({ email, ip }).returning({ id: f.id });
  const response = await auth.api.signInEmail({ body: { email, password }, headers: request.headers, asResponse: true }).catch(() => null);
  if (!response?.ok) {
    await db.delete(f).where(lt(f.at, sql`now() - interval '1 day'`));
    return { error: "The email or password is wrong, or the account is blocked." };
  }
  await db.delete(f).where(or(eq(f.id, attempt!.id), and(eq(f.email, email), eq(f.ip, ip))));
  return { headers: cookies(response) };
}

export function cookies(from: Response | { headers: Headers }) {
  const headers = new Headers();
  for (const cookie of from.headers.getSetCookie()) headers.append("set-cookie", cookie);
  return headers;
}

/** Easy to read out loud: no look-alike characters. About 95 bits. */
export function temporaryPassword() {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => letters[randomInt(letters.length)]).join("")).join("-");
}
