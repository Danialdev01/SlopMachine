import { data } from "react-router";
import { requireAdmin } from "../../server/auth.ts";
import { receivePack } from "../../server/setup.ts";
import type { Route } from "./+types/connections.pack";

/** Takes the ZIP as the plain request body, so it goes to disk without passing through memory. There is no way to read it back. */
export async function action({ request }: Route.ActionArgs) {
  const me = await requireAdmin(request);
  const reply = (body: { done: string } | { error: string }, status = 200) => data(body, { status, headers: { "cache-control": "no-store" } });
  if (request.method !== "PUT") return reply({ error: "Unknown action." }, 405);
  if (request.headers.get("x-own-licence") !== "yes") return reply({ error: "Confirm first that you own the licence." }, 400);
  const answer = await receivePack(request.body, Number(request.headers.get("content-length") ?? 0) || 0, me.id);
  return reply(answer, "error" in answer ? 400 : 200);
}

export const loader = () => new Response("Not found", { status: 404 });
