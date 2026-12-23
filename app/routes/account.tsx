import { data, Form, redirect, useNavigation } from "react-router";
import { eq } from "drizzle-orm";
import { auth, cookies, PASSWORD_MAX, PASSWORD_MIN, requireUser } from "../../server/auth.ts";
import { db } from "../../server/db/index.ts";
import { user } from "../../server/db/schema.ts";
import type { Route } from "./+types/account";

export const meta = () => [{ title: "Account · SlopMachine" }];

export async function loader({ request }: Route.LoaderArgs) {
  const person = await requireUser(request, { allowTemporaryPassword: true });
  const [row] = await db.select({ temporary: user.mustChangePassword }).from(user).where(eq(user.id, person.id));
  return { person, temporary: row?.temporary ?? false, min: PASSWORD_MIN, saved: new URL(request.url).searchParams.has("saved") };
}

export async function action({ request }: Route.ActionArgs) {
  const person = await requireUser(request, { allowTemporaryPassword: true });
  const form = await request.formData();
  const [current, next, again] = ["current", "next", "again"].map((name) => String(form.get(name) ?? ""));
  const wrong = (error: string) => data({ error }, { status: 400 });
  if (next!.length < PASSWORD_MIN || next!.length > PASSWORD_MAX) return wrong(`Use ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`);
  if (next !== again) return wrong("The two new passwords are different.");
  if (next === current) return wrong("Choose a password that is different from the current one.");
  // Also signs out every other device.
  const response = await auth.api.changePassword({ body: { currentPassword: current!, newPassword: next!, revokeOtherSessions: true }, headers: request.headers, asResponse: true });
  if (!response.ok) return wrong("The current password is wrong.");
  const [before] = await db.select({ temporary: user.mustChangePassword }).from(user).where(eq(user.id, person.id));
  await db.update(user).set({ mustChangePassword: false }).where(eq(user.id, person.id));
  return redirect(before?.temporary ? "/" : "/account?saved", { headers: cookies(response) });
}

export default function Account({ loaderData: { person, temporary, min, saved }, actionData }: Route.ComponentProps) {
  const busy = useNavigation().formMethod === "POST";
  return (
    <div className="narrow">
      <h1>{temporary ? "Choose your password" : "Account"}</h1>
      <p className="lead">{temporary ? "You signed in with a temporary password. Choose your own to continue." : `${person.name}, ${person.email}`}</p>
      {!temporary && <h2>Change password</h2>}
      <Form method="post" className="stack">
        {actionData?.error && <p className="note bad" role="alert">{actionData.error}</p>}
        {saved && !actionData && <p className="note good" role="status">Password changed. Other devices were signed out.</p>}
        <input type="hidden" name="username" autoComplete="username" value={person.email} readOnly />
        <label>{temporary ? "Temporary password" : "Current password"}<input name="current" type="password" autoComplete="current-password" required /></label>
        <label>New password<input name="next" type="password" autoComplete="new-password" minLength={min} required aria-describedby="rule" /><small id="rule">At least {min} characters. A few random words work well.</small></label>
        <label>New password again<input name="again" type="password" autoComplete="new-password" required /></label>
        <button className="button" disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
      </Form>
    </div>
  );
}
