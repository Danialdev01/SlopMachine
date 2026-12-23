import { router, usePage } from "@inertiajs/react";
import { ArrowRight, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { usable } from "../components/create/Ai";
import { Draft } from "../components/create/Draft";
import { Generate } from "../components/create/Generate";
import { Idea } from "../components/create/Idea";
import { Problem, Stepper } from "../components/create/parts";
import { Preview } from "../components/create/Preview";
import { Publish } from "../components/create/Publish";
import {
    active,
    stepNames,
    steps,
    taskStep,
    type Act,
    type CreateData,
    type Film,
    type FilmPlan,
    type Narration,
    type Step,
    type Target,
    type Task,
} from "../components/create/types";
import { useStudio } from "../context";
import { planApi } from "../planApi";
import "../../css/create.css";

const leave = "Leave without saving your changes?";
const finished = {
    draft: "The draft is ready",
    preview: "The preview is ready",
    designs: "The designs are ready",
    video: "The video is ready",
    ask: "The AI is done",
};

/** Where the work is: the step a running or failed job belongs to, else the furthest one. */
function landing(film: Film | null): Step {
    if (!film) return "idea";
    const { job } = film;
    if (job?.task === "idea" && !film.plan) return "idea";
    if (job && (active(job) || job.state === "failed"))
        return job.kind === "ask"
            ? job.target
                ? "draft"
                : taskStep[job.task!]
            : job.kind === "video"
              ? "generate"
              : job.kind === "designs"
                ? "draft"
                : job.kind;
    return film.step;
}

/** Server props, kept fresh while a job runs and the tab is visible. */
function useFilm(given: Film | null) {
    const [polled, setPolled] = useState<{ base: Film; film: Film }>();
    const [lost, setLost] = useState("");
    const film = polled && polled.base === given ? polled.film : given;
    const id = film?.id;
    const working = active(film?.job ?? null);
    useEffect(() => {
        if (!id || !given || !working) return;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let stopped = false;
        const read = async () => {
            try {
                const next = await planApi<{ film: Film }>(
                    `/v1/films/${id}/status`,
                );
                if (stopped) return;
                setLost("");
                setPolled({ base: given, film: next.film });
            } catch (e) {
                if (stopped) return;
                const status = (e as { status?: number }).status;
                if (status && status < 500 && status !== 429) {
                    stopped = true;
                    setLost("Progress stopped updating. Reload the page.");
                    return;
                }
                setLost("The studio cannot be reached. Trying again.");
            }
            wait();
        };
        const wait = () => {
            clearTimeout(timer);
            if (!stopped && !document.hidden) timer = setTimeout(read, 3000);
        };
        const shown = () => {
            clearTimeout(timer);
            if (!stopped && !document.hidden) read();
        };
        wait();
        document.addEventListener("visibilitychange", shown);
        return () => {
            stopped = true;
            clearTimeout(timer);
            document.removeEventListener("visibilitychange", shown);
        };
    }, [id, given, working]);
    return [film, working ? lost : ""] as const;
}

export function Create() {
    const { create } = useStudio();
    return create && <Room key={create.film?.id ?? "new"} data={create} />;
}

function Room({ data }: { data: CreateData }) {
    const { brand, notify } = useStudio();
    const errors = usePage().props.errors as Record<string, string>;
    const [film, lost] = useFilm(data.film);
    // A link to one part of Research and draft (?part=voices) opens that step.
    const [wanted, setWanted] = useState<Step>(() =>
        data.film?.plan &&
        new URLSearchParams(window.location.search).has("part")
            ? "draft"
            : landing(data.film),
    );
    const [changed, setChanged] = useState<{
        version: number;
        plan: FilmPlan;
    }>();
    const [pasting, setPasting] = useState(false);
    const [typing, setTyping] = useState(false);
    const [requests, setRequests] = useState(0);
    const busy = requests > 0;
    const [seen, setSeen] = useState<object>();
    const [picked, pick] = useState({
        writer: data.film?.writer ?? "",
        model: data.film?.model ?? "",
    });
    const ai = {
        ...picked,
        set: (writer: string, model: string) => {
            pick({ writer, model });
            if (film) act("writer", { writer, model });
        },
    };
    const [narration, narrate] = useState<Pick<Narration, "voice" | "model">>({
        voice: data.voice.reason ? "studio" : "elevenlabs",
        model: data.voice.model ?? data.voice.models[0].id,
    });
    const open = film?.step ?? "idea";
    const view = steps[Math.min(steps.indexOf(wanted), steps.indexOf(open))];
    const job = film?.job ?? null;
    const unsaved = !!changed || typing;

    useEffect(() => {
        if (!unsaved) return;
        const close = (e: BeforeUnloadEvent) => e.preventDefault();
        window.addEventListener("beforeunload", close);
        const off = router.on("before", (e) => {
            const { method, url, prefetch } = e.detail.visit;
            if (
                method === "get" &&
                !prefetch &&
                url.pathname !== location.pathname &&
                !confirm(leave)
            )
                return false;
        });
        return () => {
            window.removeEventListener("beforeunload", close);
            off();
        };
    }, [unsaved]);

    // A job that ends while the page is open says so, and a finished video opens itself.
    const [last, setLast] = useState(job);
    const ended = active(last) && job?.id === last?.id && !active(job);
    if (last !== job) {
        setLast(job);
        if (ended && job?.state === "succeeded" && job.kind === "video")
            setWanted("publish");
    }
    const state = job && !active(job) ? job.id + job.state : "";
    const [told, setTold] = useState(state);
    useEffect(() => {
        if (!state || state === told) return;
        setTold(state);
        if (job?.state === "succeeded") notify(finished[job.kind]);
    }, [state, told, job, notify]);

    const act: Act = useCallback(
        (path, body, done, method = "post") => {
            if (!film) return;
            router.visit(`/v1/films/${film.id}${path ? "/" + path : ""}`, {
                method,
                data: { ...body, brand_id: brand.id } as never,
                preserveScroll: true,
                preserveState: true,
                onStart: () => setRequests((n) => n + 1),
                onFinish: () => setRequests((n) => n - 1),
                onSuccess: (page) =>
                    done?.((page.props.create as CreateData).film!),
            });
        },
        [film, brand.id],
    );
    const save = (then?: () => void) =>
        changed
            ? act(
                  "plan",
                  changed,
                  (saved) => {
                      // Typing that went on during the save stays unsaved.
                      setChanged((c) =>
                          c === changed || !c
                              ? undefined
                              : { ...c, version: saved.version },
                      );
                      then?.();
                  },
                  "put",
              )
            : then?.();
    const ask = (
        task: Task,
        wish: string,
        shots?: number[],
        target?: Target,
    ) => {
        const chosen = usable(data.writers, ai);
        if (!chosen) return;
        const { writer, model } = chosen;
        save(() =>
            act(
                "ask",
                { task, wish, shots, target, writer: writer.id, model },
                () => pick({ writer: writer.id, model }),
            ),
        );
    };
    const show = (step: Step) => {
        setSeen(errors);
        setWanted(step);
        window.scrollTo(0, 0);
    };
    const go = (step: Step) => {
        if (step === view) return;
        if (typing && !confirm(leave)) return;
        if (changed) save(() => show(step));
        else show(step);
    };

    const general =
        errors !== seen &&
        view !== "idea" &&
        (errors.film ??
            errors.brand_id ??
            errors.template ??
            errors.shots ??
            errors.writer ??
            errors.model ??
            errors.wish ??
            errors.voice);
    const unfinished = data.films.filter(
        (f) => f.id !== film?.id && (f.step !== "publish" || f.busy),
    );
    const common = {
        data,
        film: film!,
        act,
        busy,
        go,
        ai,
        ask,
        narration: {
            ...narration,
            set: (voice: Narration["voice"], model: string) =>
                narrate({ voice, model }),
        },
    };
    const improved =
        job?.task === "idea" && job.state === "succeeded" ? job.id : "idea";
    return (
        <div className="create">
            {!film && unfinished.length > 0 && (
                <nav className="create-resume" aria-label="Unfinished videos">
                    <h2>Unfinished</h2>
                    <ul>
                        {unfinished.slice(0, 3).map((f) => (
                            <li key={f.id}>
                                <button
                                    type="button"
                                    onClick={() =>
                                        router.visit("/create/" + f.id)
                                    }
                                >
                                    <strong>{f.title}</strong>
                                    <small>
                                        {f.busy ? "Working" : stepNames[f.step]}
                                    </small>
                                    <ArrowRight size={15} aria-hidden="true" />
                                </button>
                            </li>
                        ))}
                    </ul>
                </nav>
            )}
            {film && (
                <div className="create-head">
                    <h2>{film.title}</h2>
                    <button
                        type="button"
                        className="create-quiet"
                        disabled={busy}
                        onClick={() => {
                            if (
                                confirm(
                                    `Delete “${film.title}” with its draft, preview and video? The AI’s logs and earlier output stay on the server for review.`,
                                )
                            )
                                act("", {}, undefined, "delete");
                        }}
                    >
                        <Trash2 size={15} aria-hidden="true" />
                        Delete
                    </button>
                </div>
            )}
            <Stepper view={view} open={open} go={go} />
            {general && <Problem>{general}</Problem>}
            {lost && <Problem>{lost}</Problem>}
            {view === "idea" && (
                <Idea
                    key={improved}
                    data={data}
                    film={film}
                    act={act}
                    busy={busy}
                    ai={ai}
                    guard={setTyping}
                    next={(saved, byHand) => {
                        setPasting(byHand);
                        pick({
                            writer: saved.writer ?? "",
                            model: saved.model ?? "",
                        });
                        setWanted("draft");
                        window.scrollTo(0, 0);
                        if (!byHand)
                            router.post(
                                `/v1/films/${saved.id}/draft`,
                                { brand_id: brand.id },
                                { preserveState: true },
                            );
                    }}
                />
            )}
            {view === "draft" && (
                <Draft
                    {...common}
                    show={show}
                    errors={errors === seen ? {} : errors}
                    changed={changed}
                    change={setChanged}
                    save={save}
                    pasting={pasting}
                    setPasting={setPasting}
                />
            )}
            {view === "preview" && <Preview {...common} />}
            {view === "generate" && <Generate {...common} />}
            {view === "publish" && <Publish {...common} />}
        </div>
    );
}
