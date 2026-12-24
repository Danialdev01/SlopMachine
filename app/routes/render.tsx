import { data, Form, Link, useNavigation } from "react-router";
import { ArrowLeft, Download } from "lucide-react";
import { requireAdmin, requireUser } from "../../server/auth.ts";
import { wake } from "../../server/queue.ts";
import { getRender, requestCancel } from "../../server/renders.ts";
import { isActive } from "../render-state";
import { dollars, QUALITY, State, stateLabel, Strip, When } from "../components/render";
import { useRefresh } from "../components/refresh";
import type { Route } from "./+types/render";

export const meta = () => [{ title: "Demo scene · SlopMachine" }];

export async function loader({ request, params }: Route.LoaderArgs) {
  const person = await requireUser(request);
  const found = await getRender(params.id);
  if (!found) throw data(null, { status: 404 });
  return { ...found, isAdmin: person.isAdmin, active: isActive(found.render.state) };
}

export async function action({ request, params }: Route.ActionArgs) {
  const person = await requireAdmin(request);
  if (!(await getRender(params.id))) throw data(null, { status: 404 });
  if (!(await requestCancel(person, params.id))) return data({ error: "This render can no longer be cancelled." }, { status: 409 });
  await wake(params.id).catch(() => {});
  return { error: null };
}

export default function RenderPage({ loaderData: { render: r, parts, cost, by, isAdmin, active }, actionData }: Route.ComponentProps) {
  useRefresh(active);
  const busy = useNavigation().formMethod === "POST";
  const working = parts.filter((p) => p.state === "running").length;
  return (
    <>
      <Link to="/renders" className="back"><ArrowLeft size={16} aria-hidden />Test renders</Link>
      <div className="viewer">
        <div className={r.state === "done" ? "stage" : "stage waiting"}>
          {r.state === "done" ? <video src={`/renders/${r.id}/video#t=0.1`} controls playsInline preload="metadata" /> : <p>{active ? "The video appears here when it is ready." : "No video was made."}</p>}
        </div>
        <section>
          <h1>Demo scene</h1>
          <p className="lead" aria-live="polite"><State render={r} /></p>
          {r.error && <p className="note bad">{r.error}</p>}
          {r.lostSince && active && <p className="note">Modal is not answering. The app keeps trying for 15 minutes.</p>}
          {actionData?.error && <p className="note bad" role="alert">{actionData.error}</p>}
          <div className="count"><strong>{r.frames}</strong><span>of {r.totalFrames} frames drawn{working > 0 && `, ${working} ${working === 1 ? "machine" : "machines"} working`}</span></div>
          <Strip parts={parts} total={r.totalFrames} done={r.state === "done"} />
          {parts.length > 0 && <p className="quiet">Each mark is one frame. Each group is drawn by its own machine.</p>}
          <dl>
            <div><dt>Quality</dt><dd>{QUALITY[r.quality]}</dd></div>
            <div><dt>Drawn on</dt><dd>{r.hardware === "cpu" ? "Processors" : r.hardware ? `${r.hardware} graphics card` : "Not started"}</dd></div>
            <div><dt>Cost</dt><dd>{cost?.actualMicros != null ? `${dollars(cost.actualMicros)} (estimate)` : cost ? `${active ? "Up to" : "Unknown, counted as"} ${dollars(cost.reservedMicros)}` : "Unknown"}</dd></div>
            <div><dt>Started</dt><dd><When at={r.createdAt} />{by && ` by ${by}`}</dd></div>
          </dl>
          <div className="actions">
            {r.state === "done" && <a className="button" href={`/renders/${r.id}/video?download`} download><Download size={16} aria-hidden />Download</a>}
            {isAdmin && ["queued", "running", "joining"].includes(r.state) && (
              <Form method="post"><button className="button second" disabled={busy || r.cancelRequested}>{r.cancelRequested ? stateLabel(r) + "…" : "Cancel render"}</button></Form>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
