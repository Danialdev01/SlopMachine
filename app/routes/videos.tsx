import { randomUUID } from "node:crypto";
import { data, Form, Link, redirect, useNavigation } from "react-router";
import { requireAdmin, requireUser } from "../../server/auth.ts";
import { spending } from "../../server/spending.ts";
import { createVideo, listVideos, missing } from "../../server/videos.ts";
import { useRefresh } from "../components/refresh";
import { dollars, When } from "../components/render";
import { isMoving, stateText, STEP_TEXT, stepNumber } from "../components/video/state";
import "../styles/videos.css";
import type { Route } from "./+types/videos";

export const meta = () => [{ title: "Videos · SlopMachine" }];

export async function loader({ request }: Route.LoaderArgs) {
  const person = await requireUser(request);
  const [rows, open, money] = await Promise.all([listVideos(), person.isAdmin ? missing(person) : [], person.isAdmin ? spending() : null]);
  return {
    isAdmin: person.isAdmin, missing: open, money, newId: randomUUID(),
    // Members see finished work and progress. A topic is the admin's own note until there is a title.
    rows: rows.map(({ topic, thumbnail, ...row }) => ({ ...row, name: row.title ?? (person.isAdmin ? topic : "New video"), thumbnail: thumbnail && (person.isAdmin || row.state === "done") })),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const person = await requireAdmin(request), form = await request.formData();
  const made = await createVideo(person, { id: String(form.get("id") ?? ""), topic: String(form.get("topic") ?? ""), notes: String(form.get("notes") ?? "") });
  if ("error" in made) return data({ error: made.error }, { status: 409 });
  return redirect(`/videos/${made.id}`);
}

export default function Videos({ loaderData: { isAdmin, rows, missing: open, money, newId }, actionData }: Route.ComponentProps) {
  useRefresh(rows.some(isMoving) || open.length > 0, 8);
  const busy = useNavigation().formMethod === "POST";
  return (
    <div className={isAdmin ? "desk" : "desk single"}>
      <section>
        <h1>Videos</h1>
        {rows.length === 0 ? (
          <p className="empty">{!isAdmin ? "Nothing here yet. Videos appear here as soon as an admin starts one." : open.length ? "Nothing here yet. A few things have to be set up before the first video." : "Nothing here yet. Give the first topic and Codex starts to research it."}</p>
        ) : (
          <ul className="rows videos">
            {rows.map((row) => (
              <li key={row.id}>
                <Link to={`/videos/${row.id}`}>
                  <span className="thumb">{row.thumbnail && <img src={`/videos/${row.id}/files/thumbnail.jpg`} alt="" loading="lazy" />}</span>
                  <span className="what"><strong>{row.name}</strong><span><When at={row.createdAt} />{row.by && `, ${row.by}`}</span></span>
                  <span className="how"><span className={`state ${row.state}`}>{stateText(row, isAdmin)}</span><span>{row.state === "done" || row.state === "cancelled" ? "" : `Step ${stepNumber(row.step) + 1} of ${STEP_TEXT.length}`}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {isAdmin && money && (
        <aside className="start">
          {open.length > 0 && (
            <div className="todo">
              <h2>Before you start</h2>
              <ul>{open.map((item) => <li key={item.id}>{item.href ? <Link to={item.href}>{item.text}</Link> : item.text}</li>)}</ul>
            </div>
          )}
          <h2>New video</h2>
          <Form method="post" className="stack">
            <input type="hidden" name="id" value={newId} />
            <label>Topic<textarea name="topic" rows={3} required minLength={5} maxLength={500} placeholder="The keeper who switched off his own lighthouse" /></label>
            <label>Notes <small>Optional. An angle, sources, or things to avoid.</small><textarea name="notes" rows={3} maxLength={4000} /></label>
            <button className="button" disabled={busy || open.length > 0}>{busy ? "Starting…" : "Write the script"}</button>
            {actionData?.error && <p className="note bad" role="alert">{actionData.error}</p>}
          </Form>
          <p className="quiet">You read the script before anything is paid for.</p>
          <div className="money">
            <div><span>Spent this month</span><span>{dollars(money.usedMicros)} of {dollars(money.limitMicros)}</span></div>
            <meter min={0} max={money.limitMicros || 1} value={money.usedMicros}>{dollars(money.usedMicros)}</meter>
          </div>
        </aside>
      )}
    </div>
  );
}
