import { ArrowRight, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { useState } from "react";
import { Modal } from "../../DraftForm";
import { AskAi, VoiceSummary } from "./Ai";
import { Problem, Progress } from "./parts";
import { active, isOrbital, type StepProps } from "./types";

/** Step 3: one still per shot. Approving them starts the video. */
export function Preview({
    data,
    film,
    act,
    busy,
    go,
    ai,
    ask,
    narration,
}: StepProps) {
    const [open, setOpen] = useState<number>();
    const shots = film.plan?.shots ?? [];
    const frame = (i: number) => film.previews.find((p) => p.shot === i)?.url;
    const job = film.job;
    const working = active(job);
    const locked = busy || working;
    const missing = shots.length - film.previews.length;
    const done = film.approved !== null && film.approved === film.version;
    const failed = job?.kind === "preview" && job.state === "failed";
    const draw = (shots?: number[]) => act("preview", shots ? { shots } : {});
    const update = (
        <button
            type="button"
            className="create-button"
            disabled={locked}
            onClick={() => draw()}
        >
            {failed ? "Try again" : "Update the preview"}
        </button>
    );
    return (
        <div className="create-preview">
            {working && job!.kind === "preview" && (
                <Progress
                    job={job!}
                    title="Drawing the preview"
                    note={isOrbital(film.plan) ? "One still for each beat, drawn at 8 samples. You can leave this page." : "One still for each shot. You can leave this page."}
                    cancel={() => act("cancel")}
                    busy={busy}
                />
            )}
            {working && job!.kind === "video" && (
                <p className="create-note">
                    The video is being made from this preview.
                </p>
            )}
            {!working && film.caption_preview && !film.preview_stale && (
                <p className="create-note" role="status">
                    The scene writer timed out. This preview uses animated captions.
                    Approving it keeps this look in the full video.
                </p>
            )}
            {failed && (
                <Problem action={update}>
                    {job.error ?? "The preview failed."}
                </Problem>
            )}
            {!working &&
                !failed &&
                film.preview_stale &&
                film.previews.length > 0 && (
                    <div className="create-stale">
                        <p>
                            {missing > 0
                                ? `${missing} of ${shots.length} shots still need a still.`
                                : "The draft changed after these stills were drawn."}
                        </p>
                        {update}
                    </div>
                )}
            {!film.previews.length && !working && !failed ? (
                <section className="create-empty">
                    <h2>No preview yet</h2>
                    <p>
                        See a still of all {shots.length} shots before the video
                        is made.
                    </p>
                    <button
                        type="button"
                        className="primary"
                        disabled={locked}
                        onClick={() => draw()}
                    >
                        Draw the preview
                    </button>
                </section>
            ) : (
                <ol className="create-frames">
                    {shots.map((shot, i) => (
                        <li key={i}>
                            {frame(i) ? (
                                <button
                                    type="button"
                                    className="create-frame"
                                    aria-label={`Open shot ${i + 1}`}
                                    onClick={() => setOpen(i)}
                                >
                                    <img
                                        src={frame(i)}
                                        alt=""
                                        width={540}
                                        height={960}
                                        loading="lazy"
                                    />
                                </button>
                            ) : (
                                <div className="create-frame">
                                    {working ? "Waiting" : "Not drawn"}
                                </div>
                            )}
                            <div className="create-frame-name">
                                <b>{i + 1}</b>
                                <span>
                                    {shot.beat}
                                    {frame(i) &&
                                        film.stale_shots.includes(i) && (
                                            <em>Out of date</em>
                                        )}
                                </span>
                                <button
                                    type="button"
                                    className="create-icon"
                                    aria-label={`Redraw shot ${i + 1}`}
                                    title="Redraw"
                                    disabled={locked}
                                    onClick={() => draw([i])}
                                >
                                    <RefreshCw size={15} />
                                </button>
                            </div>
                            <p>{shot.line}</p>
                        </li>
                    ))}
                </ol>
            )}
            {open !== undefined && frame(open) && (
                <Modal
                    name={`Shot ${open + 1}. ${shots[open].beat}`}
                    close={() => setOpen(undefined)}
                >
                    <div className="create-large">
                        <img
                            src={frame(open)}
                            alt={shots[open].visual || shots[open].line}
                            width={540}
                            height={960}
                        />
                        <p>{shots[open].line}</p>
                        <div>
                            <button
                                type="button"
                                className="create-button"
                                disabled={!frame(open - 1)}
                                onClick={() => setOpen(open - 1)}
                            >
                                <ChevronLeft size={15} aria-hidden="true" />
                                Previous
                            </button>
                            <button
                                type="button"
                                className="create-button"
                                disabled={!frame(open + 1)}
                                onClick={() => setOpen(open + 1)}
                            >
                                Next
                                <ChevronRight size={15} aria-hidden="true" />
                            </button>
                        </div>
                    </div>
                </Modal>
            )}
            {shots.length > 0 && !isOrbital(film.plan) && (
                <AskAi
                    task="look"
                    shots={shots.length}
                    note="Changed shots are marked out of date. Update the preview to see them."
                    {...{ data, film, act, busy, ai, ask }}
                />
            )}
            {film.previews.length > 0 && (
                <VoiceSummary {...{ data, film, narration, go }} />
            )}
            {film.previews.length > 0 && (
                <div className="create-bar">
                    <p data-hint>
                        {film.preview_stale
                            ? "Update the preview before you approve it."
                            : done
                              ? "You approved this preview."
                              : "Happy with every shot?"}
                    </p>
                    <button
                        type="button"
                        className="create-button"
                        onClick={() => go("draft")}
                    >
                        Edit the draft
                    </button>
                    {done ? (
                        <button
                            type="button"
                            className="primary"
                            onClick={() => go("generate")}
                        >
                            Go to the video
                            <ArrowRight size={17} aria-hidden="true" />
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="primary"
                            disabled={locked || film.preview_stale}
                            onClick={() =>
                                act(
                                    "approve",
                                    {
                                        version: film.version,
                                        voice: narration.voice,
                                        voice_model: narration.model,
                                    },
                                    () => go("generate"),
                                )
                            }
                        >
                            Approve and make the video
                            <ArrowRight size={17} aria-hidden="true" />
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
