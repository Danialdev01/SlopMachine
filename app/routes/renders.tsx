import { useState } from "react";
import { data, Form, Link, redirect, useNavigation } from "react-router";
import { requireAdmin, requireUser } from "../../server/auth.ts";
import { wake } from "../../server/queue.ts";
import { blocked, createRender, DEMO, DEMO_QUALITIES, demoPrice, listRenders, workerHealth } from "../../server/renders.ts";
import { spending } from "../../server/spending.ts";
import { isActive } from "../render-state";
import { dollars, QUALITY, State, When } from "../components/render";
import { useRefresh } from "../components/refresh";
import type { Route } from "./+types/renders";

export const meta = () => [{ title: "Test renders · SlopMachine" }];

export async function loader({ request }: Route.LoaderArgs) {
  const person = await requireUser(request);
  const [rows, money, health] = await Promise.all([listRenders(), spending(), workerHealth()]);
  const active = rows.some((r) => isActive(r.render.state));
  const choices = DEMO_QUALITIES.map((quality) => ({ quality, ...demoPrice(quality, health), offered: health.qualities.includes(quality), reason: blocked(quality, health, money, active) }));
  return { isAdmin: person.isAdmin, rows, money, choices, active, demoSeconds: DEMO.frames / DEMO.fps };
}

export async function action({ request }: Route.ActionArgs) {
  const person = await requireAdmin(request);
  const wanted = (await request.formData()).get("quality"), quality = DEMO_QUALITIES.find((q) => q === wanted);
  if (!quality) return data({ error: "Choose a quality." }, { status: 400 });
  const made = await createRender(person, quality);
  if ("error" in made) return data({ error: made.error }, { status: 409 });
  // If this fails, the worker finds the render by itself within 30 seconds.
  await wake(made.id).catch(() => {});
  return redirect(`/renders/${made.id}`);
}

export default function Renders({ loaderData: { isAdmin, rows, money, choices, active, demoSeconds }, actionData }: Route.ComponentProps) {
  useRefresh(active, 5);
  const busy = useNavigation().formMethod === "POST";
  const [quality, setQuality] = useState<(typeof choices)[number]["quality"]>("preview");
  const choice = choices.find((c) => c.quality === quality)!;
  const problem = actionData?.error ?? choice.reason;
  return (
    <div className={isAdmin ? "desk" : "desk single"}>
      <section>
        <h1>Test renders</h1>
        {rows.length === 0 ? (
          <p className="empty">{isAdmin ? "Nothing here yet. Start the demo render to check that Modal works." : "Nothing here yet. Test pictures of the renderer appear here."}</p>
        ) : (
          <ul className="rows">
            {rows.map(({ render: r, cost, by }) => (
              <li key={r.id}>
                <Link to={`/renders/${r.id}`}>
                  <span className="thumb">{r.state === "done" && <video src={`/renders/${r.id}/video#t=2.5`} preload="metadata" muted playsInline tabIndex={-1} aria-hidden />}</span>
                  <span className="what"><strong>Demo scene</strong><span>{QUALITY[r.quality]} quality, <When at={r.createdAt} />{by && `, ${by}`}</span></span>
                  <span className="how"><State render={r} /><span>{isActive(r.state) ? `${r.frames} of ${r.totalFrames} frames` : cost?.actualMicros != null ? dollars(cost.actualMicros) : ""}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {isAdmin && (
        <aside className="start">
          <h2>Render the demo</h2>
          <p>A {demoSeconds.toFixed(1)}-second shot, drawn on Modal. It proves that the whole path works.</p>
          <Form method="post" className="stack">
            <fieldset>
              <legend>Quality</legend>
              {choices.map((c) => (
                <label key={c.quality} className="pick">
                  <input type="radio" name="quality" value={c.quality} checked={quality === c.quality} onChange={() => setQuality(c.quality)} />
                  <span><strong>{QUALITY[c.quality]}</strong><span>{c.offered ? <>{c.estimate === null ? "Cost not known yet" : `About ${dollars(c.estimate)}`}, never more than {dollars(c.reserve)}</> : "Not available yet"}</span></span>
                </label>
              ))}
            </fieldset>
            <button className="button" disabled={busy || choice.reason !== null}>{busy ? "Starting…" : "Start render"}</button>
            {problem && <p className={actionData?.error ? "note bad" : "note"} role={actionData?.error ? "alert" : undefined}>{problem}</p>}
          </Form>
          <div className="money">
            <div><span>Spending this month</span><span>{dollars(money.usedMicros)} of {dollars(money.limitMicros)}</span></div>
            <meter min={0} max={money.limitMicros || 1} value={money.usedMicros}>{dollars(money.usedMicros)}</meter>
            <p className="quiet">All services together. Running renders count at their highest possible cost.</p>
          </div>
        </aside>
      )}
    </div>
  );
}
