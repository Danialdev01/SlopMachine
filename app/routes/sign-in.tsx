import { data, Form, redirect, useNavigation } from "react-router";
import { auth, checkOrigin, signIn } from "../../server/auth.ts";
import type { Route } from "./+types/sign-in";

export const meta = () => [{ title: "Sign in · SlopMachine" }];

export async function loader({ request }: Route.LoaderArgs) {
  const found = await auth.api.getSession({ headers: request.headers });
  if (found && !found.user.banned) throw redirect("/");
  return null;
}

export async function action({ request }: Route.ActionArgs) {
  checkOrigin(request);
  const form = await request.formData();
  const email = String(form.get("email") ?? "").slice(0, 254), password = String(form.get("password") ?? "").slice(0, 200);
  const result = await signIn(request, email, password);
  if ("error" in result) return data({ error: result.error, email }, { status: 400 });
  const next = new URL(request.url).searchParams.get("next") ?? "/";
  // Only paths inside this app.
  return redirect(/^\/(?![/\\])[\w/-]*$/.test(next) ? next : "/", { headers: result.headers });
}

export default function SignIn({ actionData }: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  return (
    <main className="door">
      <div className="door-strip" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</div>
      <section>
        <p className="wordmark">SlopMachine</p>
        <h1>Sign in</h1>
        <Form method="post" className="stack">
          {actionData?.error && <p className="note bad" role="alert">{actionData.error}</p>}
          <label>Email<input name="email" type="email" autoComplete="username" required defaultValue={actionData?.email} autoFocus /></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
          <button className="button" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </Form>
        <p className="quiet">No account, or forgot your password? Ask your admin.</p>
      </section>
    </main>
  );
}
