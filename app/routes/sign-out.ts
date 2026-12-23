import { redirect } from "react-router";
import { auth, checkOrigin, cookies } from "../../server/auth.ts";
import type { Route } from "./+types/sign-out";

export const loader = () => redirect("/");

export async function action({ request }: Route.ActionArgs) {
  checkOrigin(request);
  const response = await auth.api.signOut({ headers: request.headers, asResponse: true });
  return redirect("/sign-in", { headers: cookies(response) });
}
