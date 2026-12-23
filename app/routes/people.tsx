import { data, Form, useNavigation } from "react-router";
import { asc, eq } from "drizzle-orm";
import { auth, requireAdmin, temporaryPassword } from "../../server/auth.ts";
import { db } from "../../server/db/index.ts";
import { user } from "../../server/db/schema.ts";
import type { Route } from "./+types/people";

export const meta = () => [{ title: "People · SlopMachine" }];

export async function loader({ request }: Route.LoaderArgs) {
  const me = await requireAdmin(request);
  const people = await db.select({ id: user.id, name: user.name, email: user.email, role: user.role, banned: user.banned, waiting: user.mustChangePassword }).from(user).orderBy(asc(user.createdAt));
  return { me: me.id, people };
}

type Result = { error?: string; secret?: { email: string; password: string }; done?: string };

export async function action({ request }: Route.ActionArgs) {
  const me = await requireAdmin(request);
  const form = await request.formData(), intent = form.get("intent"), headers = request.headers;
  const reply = (result: Result, status = 200) => data(result, { status });

  if (intent === "add") {
    const name = String(form.get("name") ?? "").trim().slice(0, 80), email = String(form.get("email") ?? "").trim().toLowerCase();
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({ error: "Enter a name and a valid email." }, 400);
    if ((await db.select({ id: user.id }).from(user).where(eq(user.email, email))).length) return reply({ error: "That email already has an account." }, 409);
    const password = temporaryPassword();
    await auth.api.createUser({ body: { name, email, password, role: form.get("role") === "admin" ? "admin" : "user" }, headers });
    return reply({ secret: { email, password } });
  }

  const [target] = await db.select().from(user).where(eq(user.id, String(form.get("id") ?? "")));
  if (!target) return reply({ error: "That person no longer exists." }, 404);
  // Admins cannot lock themselves out, so there is always one left.
  if (target.id === me.id) return reply({ error: "Use the Account page for your own account." }, 400);

  if (intent === "reset") {
    const password = temporaryPassword();
    await db.update(user).set({ mustChangePassword: true }).where(eq(user.id, target.id));
    await auth.api.setUserPassword({ body: { userId: target.id, newPassword: password }, headers });
    await auth.api.revokeUserSessions({ body: { userId: target.id }, headers });
    return reply({ secret: { email: target.email, password } });
  }
  if (intent === "block") {
    await auth.api.banUser({ body: { userId: target.id }, headers });
    return reply({ done: `${target.name} is blocked and signed out.` });
  }
  if (intent === "unblock") {
    await auth.api.unbanUser({ body: { userId: target.id }, headers });
    return reply({ done: `${target.name} can sign in again.` });
  }
  return reply({ error: "Unknown action." }, 400);
}

export default function People({ loaderData: { me, people }, actionData }: Route.ComponentProps) {
  const busy = useNavigation().formMethod === "POST";
  const result = actionData as Result | undefined;
  return (
    <div className="desk">
      <section>
        <h1>People</h1>
        {result?.secret && (
          <div className="note good secret" role="status">
            <p>Temporary password for {result.secret.email}. It is shown only once, so send it to them now.</p>
            <code>{result.secret.password}</code>
          </div>
        )}
        {result?.done && <p className="note good" role="status">{result.done}</p>}
        {result?.error && <p className="note bad" role="alert">{result.error}</p>}
        <ul className="people">
          {people.map((p) => (
            <li key={p.id}>
              <span className="what"><strong>{p.name}{p.id === me && " (you)"}</strong><span>{p.email}</span></span>
              <span className="role">{p.role === "admin" ? "Admin" : "Member"}{p.banned ? ", blocked" : p.waiting ? ", has a temporary password" : ""}</span>
              {p.id !== me && (
                <Form method="post" className="inline">
                  <input type="hidden" name="id" value={p.id} />
                  <button className="plain" name="intent" value="reset" disabled={busy} aria-label={`Reset password for ${p.name}`}>Reset password</button>
                  <button className="plain" name="intent" value={p.banned ? "unblock" : "block"} disabled={busy} aria-label={`${p.banned ? "Unblock" : "Block"} ${p.name}`}>{p.banned ? "Unblock" : "Block"}</button>
                </Form>
              )}
            </li>
          ))}
        </ul>
      </section>
      <aside className="start">
        <h2>Add a person</h2>
        <Form method="post" className="stack" key={people.length}>
          <input type="hidden" name="intent" value="add" />
          <label>Name<input name="name" required maxLength={80} autoComplete="off" /></label>
          <label>Email<input name="email" type="email" required autoComplete="off" /></label>
          <fieldset>
            <legend>Role</legend>
            <label className="pick"><input type="radio" name="role" value="user" defaultChecked /><span><strong>Member</strong><span>Can watch and download videos</span></span></label>
            <label className="pick"><input type="radio" name="role" value="admin" /><span><strong>Admin</strong><span>Can also start renders and manage people. Needs their own licence for the skill.</span></span></label>
          </fieldset>
          <button className="button" disabled={busy}>Add person</button>
        </Form>
      </aside>
    </div>
  );
}
