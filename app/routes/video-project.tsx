import { useState } from "react";
import { data, Form, Link, redirect, useNavigation } from "react-router";
import { ArrowLeft, Download } from "lucide-react";
import { requireAdmin, requireUser } from "../../server/auth.ts";
import type { Stage } from "../../server/types.ts";
import {
  acceptProblems, approve, askChanges, cancelVideo, continueVideo, dataOf, deleteVideo, getVideo, pauseVideo, retryStep, saveScript, stampOf, type Answer,
} from "../../server/videos.ts";
import { useRefresh } from "../components/refresh";
import { dollars, When } from "../components/render";
import { Checks, Gallery, Steps } from "../components/video/parts";
import { Publish } from "../components/video/publish";
import { Facts, ScriptEditor } from "../components/video/script";
import { isMoving, stateText } from "../components/video/state";
import "../styles/videos.css";
import type { Route } from "./+types/video-project";

export const meta = ({ loaderData }: Route.MetaArgs) => [{ title: `${loaderData?.name ?? "Video"} · SlopMachine` }];

export async function loader({ request, params }: Route.LoaderArgs) {
  const person = await requireUser(request), found = await getVideo(params.id);
  if (!found) throw data(null, { status: 404 });
  const { video: v, steps, files, approvals, costs, by } = found, done = v.state === "done";
  // The address changes with the content, so a new version is never hidden by the browser's copy.
  const url = (name: string) => { const file = files.find((f) => f.name === name); return file ? `/videos/${v.id}/files/${name}?v=${file.sha256.slice(0, 8)}` : null; };
  const base = {
    id: v.id, state: v.state, step: v.step, stage: v.stage, cancelRequested: v.cancelRequested, createdAt: v.createdAt, by, isAdmin: person.isAdmin,
    name: v.title ?? (person.isAdmin ? v.topic : "New video"),
    film: done || (person.isAdmin && v.stage === "final") ? url("final.mp4") : null, thumbnail: done || person.isAdmin ? url("thumbnail.jpg") : null,
    publish: done ? v.script?.publish ?? null : null,
  };
  if (!person.isAdmin) return { ...base, work: null };
  const now = steps.filter((s) => s.step === v.step).at(-1), info = now ? dataOf(now) : {};
  const sheet = files.filter((f) => f.kind === "sheet").sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  return { ...base, publish: v.script?.publish ?? null, work: {
    topic: v.topic, activity: v.activity, problem: v.problem, resumeAt: v.resumeAt, script: v.script, stamp: stampOf(v.script), costs, approvals,
    round: now?.round ?? 0, turn: info.turn ?? 1, ask: info.ask ?? null, summary: info.summary ?? null, problems: info.problems ?? [], checks: info.checks ?? [],
    pictures: (info.pictures ?? []).flatMap((name, i) => { const at = url(name); return at ? [{ url: at, time: info.times?.[i] ?? null }] : []; }),
    sheet: sheet ? url(sheet.name) : null, voice: url("vo.mp3"),
  } };
}

export async function action({ request, params }: Route.ActionArgs) {
  const person = await requireAdmin(request), form = await request.formData(), id = params.id;
  const text = (name: string) => String(form.get(name) ?? ""), round = Number(text("round")), stage = text("stage") as Stage;
  const asked = { stage, round, stamp: text("stamp") }, lines = form.has("line") ? form.getAll("line").map(String) : undefined, part = text("part");
  if (form.has("stage") && !["script", "stills", "final"].includes(stage)) return data({ error: "Reload the page and try again." }, { status: 400 });
  let answer: Answer;
  switch (text("intent")) {
    case "approve": answer = await approve(person, id, asked, lines); break;
    case "save": answer = await saveScript(person, id, asked, lines ?? []); break;
    case "changes": answer = await askChanges(person, id, asked, { notes: text("notes"), lines, part: part === "picture" || part === "sound" ? part : undefined }); break;
    case "recheck": answer = await askChanges(person, id, asked, { notes: text("notes"), lines, recheck: true }); break;
    case "pause": answer = await pauseVideo(person, id); break;
    case "continue": answer = await continueVideo(person, id); break;
    case "cancel": answer = await cancelVideo(person, id); break;
    case "retry": answer = await retryStep(person, id, round); break;
    case "accept": answer = await acceptProblems(person, id, round); break;
    case "delete": answer = await deleteVideo(person, id); if ("ok" in answer) return redirect("/"); break;
    default: return data({ error: "Reload the page and try again." }, { status: 400 });
  }
  return "error" in answer ? data(answer, { status: 409 }) : { error: null };
}

const SERVICE = { modal: "Modal", elevenlabs: "ElevenLabs", openai: "OpenAI key" } as const;
const STAGE = { script: "Script", stills: "Pictures", final: "Video" } as const;

export default function VideoPage({ loaderData: v, actionData }: Route.ComponentProps) {
  const { work, film } = v, busy = useNavigation().formMethod === "POST", waiting = v.state === "waiting" && !v.cancelRequested;
  useRefresh(isMoving(v) || (v.state === "paused" && Boolean(work?.resumeAt)) || (!v.isAdmin && !["done", "cancelled"].includes(v.state)), 5);
  const [notes, setNotes] = useState(""), [part, setPart] = useState("");
  const question = work && <><input type="hidden" name="stage" value={v.stage ?? ""} /><input type="hidden" name="round" value={work.round} /></>;
  return (
    <>
      <Link to="/" className="back"><ArrowLeft size={16} aria-hidden />Videos</Link>
      <header className="project">
        <h1>{v.name}</h1>
        <p className="lead" aria-live="polite"><span className={`state ${v.state}`}>{stateText(v, v.isAdmin)}</span>{work?.activity && v.state === "working" && !v.cancelRequested && <span className="activity">{work.activity}</span>}</p>
        <Steps step={v.step} state={v.state} />
      </header>
      {actionData?.error && <p className="note bad" role="alert">{actionData.error}</p>}
      {work && (v.state === "failed" || v.state === "paused") && !v.cancelRequested && (
        <section className={`trouble ${v.state}`}>
          <h2>{v.state === "paused" ? "Paused" : work.ask === "paid" ? "This may already be paid" : work.ask === "checks" ? "The checks still find problems" : "This step stopped"}</h2>
          <p>{work.problem ?? "You paused this video. Nothing new is started until you continue."}</p>
          {work.resumeAt && <p>It goes on by itself on <When at={work.resumeAt} />.</p>}
          {v.state === "failed" && work.ask !== "paid" && <Checks checks={work.checks} problems={work.problems} />}
          <Form method="post" className="actions">
            <input type="hidden" name="round" value={work.round} />
            {v.state === "paused"
              ? <button className="button" name="intent" value="continue" disabled={busy}>Continue{work.resumeAt ? " now" : ""}</button>
              : <button className="button" name="intent" value="retry" disabled={busy}>{work.ask === "paid" ? "Ask again and pay" : work.ask === "checks" ? "Let Codex keep trying" : "Try again"}</button>}
            {v.state === "failed" && work.ask === "checks" && <button className="button second" name="intent" value="accept" disabled={busy}>Go on anyway</button>}
          </Form>
        </section>
      )}

      {film && (
        <div className="viewer">
          <div className="stage"><video key={film} src={film} poster={v.thumbnail ?? undefined} controls playsInline preload="metadata" /></div>
          <div className="beside">
            {work && waiting && v.stage === "final" && (
              <section className="decide">
                <h2>Is it good enough to publish?</h2>
                <Checks checks={work.checks} problems={work.problems} />
                <Form method="post" className="actions">{question}<button className="button" name="intent" value="approve" disabled={busy}>Approve video</button><a className="button second" href={`${film}&download`} download><Download size={16} aria-hidden />Download</a></Form>
                <Form method="post" className="ask">
                  {question}
                  <fieldset><legend>What should change?</legend><div className="either">
                    {(["picture", "sound"] as const).map((name) => <label key={name}><input type="radio" name="part" value={name} required checked={part === name} onChange={() => setPart(name)} />{name === "picture" ? "The picture" : "The sound"}</label>)}
                  </div></fieldset>
                  <label>Notes<textarea name="notes" rows={4} maxLength={4000} required value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
                  <p className="quiet">{part === "sound" ? "Only new sounds are paid for. The picture stays." : "A new picture means drawing the whole film again, which is the most expensive step."}</p>
                  <button className="button second" name="intent" value="changes" disabled={busy || !notes.trim() || !part}>Ask for changes</button>
                </Form>
              </section>
            )}
            {v.state === "done" && <div className="actions first"><a className="button" href={`${film}&download`} download><Download size={16} aria-hidden />Download video</a>{v.thumbnail && <a className="button second" href={`${v.thumbnail}&download`} download>Thumbnail</a>}</div>}
            {v.publish && <Publish publish={v.publish} />}
          </div>
        </div>
      )}

      {work && waiting && v.stage === "script" && work.script && (
        <div className="desk review">
          <section><h2>Read it aloud, then decide</h2><ScriptEditor key={`${work.round}-${work.stamp}`} script={work.script} round={work.round} stamp={work.stamp} problems={work.problems} busy={busy} notes={notes} setNotes={setNotes} /></section>
          <Facts script={work.script} />
        </div>
      )}

      {work && waiting && v.stage === "stills" && (
        <section className="decide pictures">
          <h2>Does it look right?</h2>
          <p className="intro">These are still pictures from the film. The place, the light, the characters and the framing should be right. Movement comes next.</p>
          <Gallery pictures={work.pictures} />
          <div className="columns">
            <div>
              {work.summary && <p>{work.summary}</p>}
              <Checks checks={work.checks} problems={work.problems} />
            </div>
            <Form method="post" className="ask">
              {question}
              <button className="button" name="intent" value="approve" disabled={busy}>Approve pictures</button>
              <label>Or say what should change<textarea name="notes" rows={4} maxLength={4000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="At 12 s the captain is too small." /></label>
              <button className="button second" name="intent" value="changes" disabled={busy || !notes.trim()}>Ask for changes</button>
            </Form>
          </div>
        </section>
      )}

      {work && !waiting && !film && work.sheet && v.state !== "cancelled" && (
        <section className="latest"><h2>Newest pictures</h2>{work.pictures.length ? <Gallery pictures={work.pictures} /> : <img src={work.sheet} alt="Overview of the newest pictures" />}</section>
      )}
      {!work && !film && <p className="empty">{v.state === "cancelled" ? "This video was cancelled." : "The video appears here when it is finished."}</p>}

      {work && (
        <div className="under">
          <section>
            <h2>Details</h2>
            <dl>
              <div><dt>Topic</dt><dd>{work.topic}</dd></div>
              <div><dt>Started</dt><dd><When at={v.createdAt} />{v.by && ` by ${v.by}`}</dd></div>
              <div><dt>Cost so far</dt><dd>{work.costs.length === 0 ? "Nothing yet" : <><strong>{dollars(work.costs.reduce((sum, c) => sum + c.micros, 0))}</strong>{work.costs.map((c) => <span className="cost" key={c.service}>{SERVICE[c.service]}: {c.open && "up to "}{dollars(c.micros)}</span>)}</>}</dd></div>
              {work.voice && <div><dt>Voice</dt><dd><audio src={work.voice} controls preload="none" /></dd></div>}
            </dl>
            <Form method="post" className="actions" onSubmit={(event) => {
              const intent = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value;
              if (intent === "cancel" && !confirm("Cancel this video? Money already spent is not returned.")) event.preventDefault();
              if (intent === "delete" && !confirm("Delete this video and all its files? This cannot be undone.")) event.preventDefault();
            }}>
              {v.state === "working" && !v.cancelRequested && <button className="button second" name="intent" value="pause" disabled={busy}>Pause</button>}
              {["done", "cancelled"].includes(v.state)
                ? <button className="plain" name="intent" value="delete" disabled={busy}>Delete video</button>
                : <button className="plain" name="intent" value="cancel" disabled={busy || v.cancelRequested}>{v.cancelRequested ? "Cancelling…" : "Cancel video"}</button>}
            </Form>
          </section>
          {work.approvals.length > 0 && (
            <section>
              <h2>Decisions</h2>
              <ul className="history">{work.approvals.map((a, i) => <li key={i}><p><strong>{STAGE[a.stage]} {a.approved ? "approved" : "sent back"}</strong> <span className="quiet"><When at={a.at} />{a.by && `, ${a.by}`}</span></p>{a.notes && <p>{a.notes}</p>}</li>)}</ul>
            </section>
          )}
          {work.script && !(waiting && v.stage === "script") && (
            <details className="read"><summary>Script and sources</summary><ol className="lines">{work.script.lines.map((line) => <li key={line.id}>{line.text}</li>)}</ol><Facts script={work.script} /></details>
          )}
        </div>
      )}
    </>
  );
}
