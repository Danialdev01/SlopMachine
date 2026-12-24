import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Copy, X } from "lucide-react";
import type { StepName, VideoState } from "../../../server/types.ts";
import type { Check as CheckResult } from "../../../server/videos.ts";
import { STEP_TEXT, stepNumber } from "./state";

/** The seven steps as one strip of film. On a phone only the current one keeps its name. */
export function Steps({ step, state }: { step: StepName; state: VideoState }) {
  const now = state === "done" ? STEP_TEXT.length : stepNumber(step);
  return (
    <ol className="steps" aria-label="Steps">
      {STEP_TEXT.map((s, i) => (
        <li key={s.id} className={i < now ? "past" : i === now ? `now ${state}` : undefined} aria-current={i === now ? "step" : undefined}>
          <i aria-hidden /><span><b>{i + 1}</b> {s.name}<span className="sr">{i < now ? ", done" : i === now ? ", current" : ""}</span></span>
        </li>
      ))}
    </ol>
  );
}

export function Checks({ checks, problems }: { checks: CheckResult[]; problems: string[] }) {
  const passed = checks.filter((check) => check.ok);
  if (!checks.length && !problems.length) return null;
  return (
    <div className="checks">
      {problems.length > 0 && <><h3>Open points</h3><ul>{problems.map((text, i) => <li key={i}>{text}</li>)}</ul></>}
      {passed.length > 0 && <p className="quiet">Passed: {passed.map((check) => check.name).join(", ")}</p>}
    </div>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, set] = useState<"" | "done" | "failed">("");
  useEffect(() => { if (!state) return; const timer = setTimeout(set, 2500, ""); return () => clearTimeout(timer); }, [state]);
  return (
    <button type="button" className="plain copy" aria-label={state === "done" ? `${label} copied` : `Copy ${label.toLowerCase()}`} onClick={() => { void Promise.resolve().then(() => navigator.clipboard.writeText(text)).then(() => set("done"), () => set("failed")); }}>
      {state === "done" ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}<span aria-live="polite">{state === "done" ? "Copied" : state === "failed" ? "Select it by hand" : "Copy"}</span>
    </button>
  );
}

export type Picture = { url: string; time: number | null };
export function Gallery({ pictures }: { pictures: Picture[] }) {
  const [open, setOpen] = useState<number | null>(null), dialog = useRef<HTMLDialogElement>(null);
  const shown = open === null ? null : pictures[open];
  const label = (picture: Picture, i: number) => (picture.time === null ? `Picture ${i + 1}` : `${picture.time.toFixed(1)} s`);
  const move = (by: number) => setOpen((i) => (i === null ? i : (i + by + pictures.length) % pictures.length));
  return (
    <>
      <ul className="gallery">
        {pictures.map((picture, i) => (
          <li key={picture.url}>
            <button type="button" onClick={() => { setOpen(i); dialog.current?.showModal(); }} aria-label={`Enlarge the picture at ${label(picture, i)}`}><img src={picture.url} alt="" loading="lazy" width={1080} height={1920} /></button>
            <span>{label(picture, i)}</span>
          </li>
        ))}
      </ul>
      <dialog ref={dialog} className="large" aria-label="Enlarged picture" onClose={() => setOpen(null)} onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}
        onKeyDown={(event) => { if (event.key === "ArrowRight") move(1); if (event.key === "ArrowLeft") move(-1); }}>
        {shown && <>
          <img src={shown.url} alt={`The film at ${label(shown, open!)}`} />
          <div>
            <button type="button" className="plain" onClick={() => move(-1)} aria-label="Previous picture"><ChevronLeft size={22} aria-hidden /></button>
            <span>{label(shown, open!)}, {open! + 1} of {pictures.length}</span>
            <button type="button" className="plain" onClick={() => move(1)} aria-label="Next picture"><ChevronRight size={22} aria-hidden /></button>
            <button type="button" className="plain" onClick={() => dialog.current?.close()} aria-label="Close"><X size={22} aria-hidden /></button>
          </div>
        </>}
      </dialog>
    </>
  );
}
