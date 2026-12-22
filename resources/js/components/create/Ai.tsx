import { Link } from "@inertiajs/react";
import { Sparkles, Undo2 } from "lucide-react";
import { useState } from "react";
import { useStudio } from "../../context";
import { Problem, Progress } from "./parts";
import {
    active,
    taskStep,
    type Ai,
    type Narration,
    type StepProps,
    type Task,
    type Writer,
} from "./types";

const groups: [Writer["kind"], string][] = [
    ["subscription", "Subscriptions"],
    ["api", "API keys"],
    ["manual", "Any chat app"],
];

/** The chosen AI when it can work here, else the first one that can. */
export function usable(writers: Writer[], ai: Ai) {
    const list = writers.filter((w) => w.kind !== "manual" && w.ready);
    const writer = list.find((w) => w.id === ai.writer) ?? list[0];
    const model =
        writer?.models.find((m) => m.id === ai.model) ?? writer?.models[0];
    return writer && { writer, model: model?.id ?? "" };
}

/** Provider and model, the same in every step. */
export function AiPicker({
    writers,
    ai,
    manual = false,
    disabled = false,
}: {
    writers: Writer[];
    ai: Ai;
    /** Offer copy and paste as well. */
    manual?: boolean;
    disabled?: boolean;
}) {
    const { pagePaths } = useStudio();
    const now = manual
        ? {
              writer:
                  writers.find((w) => w.id === ai.writer) ??
                  writers.find((w) => w.kind === "manual")!,
              model: ai.model,
          }
        : usable(writers, ai);
    const list = writers.filter((w) => manual || w.kind !== "manual");
    return (
        <div className="create-ai">
            <label>
                AI provider
                <select
                    name="ai_provider"
                    disabled={disabled || !now}
                    value={now?.writer.id ?? ""}
                    onChange={(e) => {
                        const next = writers.find(
                            (w) => w.id === e.target.value,
                        )!;
                        ai.set(next.id, next.models[0]?.id ?? "");
                    }}
                >
                    {!now && <option value="">None connected</option>}
                    {groups.map(([kind, name]) => {
                        const mine = list.filter((w) => w.kind === kind);
                        return (
                            mine.length > 0 && (
                                <optgroup key={kind} label={name}>
                                    {mine.map((w) => (
                                        <option
                                            key={w.id}
                                            value={w.id}
                                            disabled={!w.ready}
                                        >
                                            {w.name}
                                            {w.reason && ` (${w.reason})`}
                                        </option>
                                    ))}
                                </optgroup>
                            )
                        );
                    })}
                </select>
            </label>
            {now && now.writer.models.length > 0 && (
                <label>
                    Model
                    <select
                        name="ai_model"
                        disabled={disabled}
                        value={now.model}
                        onChange={(e) => ai.set(now.writer.id, e.target.value)}
                    >
                        {now.writer.models.map((m) => (
                            <option key={m.id} value={m.id}>
                                {m.name}
                            </option>
                        ))}
                    </select>
                </label>
            )}
            <Link href={pagePaths["AI providers"]}>
                {now ? "Manage" : "Connect an AI"}
            </Link>
        </div>
    );
}

const asks: Record<
    Exclude<Task, "idea" | "voices">,
    { title: string; about: string; hint: string; go: string; ideas: string[] }
> = {
    script: {
        title: "Change it with AI",
        about: "The AI edits the script and storyboard. Everything else stays as it is.",
        hint: "Make the ending funnier and cut the second shot",
        go: "Change the draft",
        ideas: ["Make it funnier", "Shorten it", "Use simpler words"],
    },
    look: {
        title: "Change the pictures with AI",
        about: "The AI changes sets, cameras, characters and props. The script stays as it is.",
        hint: "Set the kitchen shots at night with warm lamp light",
        go: "Change the pictures",
        ideas: ["More close-ups", "Warmer light", "Vary the camera more"],
    },
    voice: {
        title: "Direct the voice with AI",
        about: "The AI writes how each line is spoken. The words and pictures stay as they are.",
        hint: "Start hushed, then get more excited (optional)",
        go: "Direct the voice",
        ideas: ["Calm and warm", "Full of energy", "Like a storyteller"],
    },
    post: {
        title: "Write the post text with AI",
        about: "The AI writes the title, caption and hashtags. The video stays as it is.",
        hint: "Aim it at food lovers in Penang (optional)",
        go: "Write the post text",
        ideas: ["Make it playful", "Keep it short", "Ask a question"],
    },
};

/** The voices a video made now would use, and a way back to change them. */
export function VoiceSummary({
    data,
    film,
    narration,
    go,
}: Pick<StepProps, "data" | "film" | "narration" | "go">) {
    const eleven = narration.voice === "elevenlabs" && !data.voice.reason;
    const model = data.voice.models.find((m) => m.id === narration.model)?.name;
    const speakers = Object.entries(film.speakers);
    const missing = eleven
        ? speakers.filter(
              ([id]) =>
                  !film.voices[id] &&
                  !(id === "narrator" && speakers.length === 1),
          )
        : [];
    return (
        <div className="create-voice-summary">
            <p>
                <strong>Voices</strong>{" "}
                {!eleven
                    ? `Studio voice${speakers.length > 1 ? `, a different one for each of ${speakers.length} speakers` : ""}.`
                    : speakers
                          .map(
                              ([id, name]) =>
                                  `${name}: ${film.voices[id]?.name ?? (id === "narrator" && speakers.length === 1 ? "your saved voice" : "not chosen")}`,
                          )
                          .join(" · ") + ` · ElevenLabs ${model ?? ""}`}
            </p>
            {missing.length > 0 && (
                <p className="create-voice-missing">
                    Choose a voice for {missing.map(([, n]) => n).join(", ")}{" "}
                    before making the video.
                </p>
            )}
            <button
                type="button"
                className="create-button"
                onClick={() => {
                    const url = new URL(window.location.href);
                    url.searchParams.set("part", "voices");
                    window.history.replaceState(window.history.state, "", url);
                    go("draft");
                }}
            >
                Change voices
            </button>
        </div>
    );
}

/** The AI's part of one step: pick who, say what, run it and take it back. */
export function AskAi({
    data,
    film,
    act,
    busy,
    ai,
    ask,
    task,
    note,
    shots,
}: Pick<StepProps, "data" | "film" | "act" | "busy" | "ai" | "ask"> & {
    task: Exclude<Task, "idea" | "voices">;
    note?: string;
    /** Let the owner limit the change to one of this many shots. */
    shots?: number;
}) {
    const [wish, setWish] = useState("");
    const [shot, setShot] = useState("");
    const text = asks[task];
    const job = film.job;
    const mine =
        job?.kind === "ask" && job.task === task && !job.target ? job : null;
    if (mine && active(job))
        return (
            <Progress
                job={mine}
                title={text.go}
                note="You can leave this page. Your current version stays until the new one is ready."
                cancel={() => act("cancel")}
                busy={busy}
            />
        );
    const ready = !!usable(data.writers, ai);
    const needed = (task === "script" || task === "look") && !wish.trim();
    const locked = busy || active(job);
    return (
        <section className="create-ask" aria-labelledby={"ask-" + task}>
            <div>
                <h2 id={"ask-" + task}>
                    <Sparkles size={17} aria-hidden="true" />
                    {text.title}
                </h2>
                <p>{text.about}</p>
            </div>
            <AiPicker writers={data.writers} ai={ai} disabled={locked} />
            {ready && (
                <>
                    {mine?.state === "failed" && (
                        <Problem>{mine.error ?? "The AI failed."}</Problem>
                    )}
                    {film.undo && mine?.state === "succeeded" && (
                        <div className="create-done" aria-live="polite">
                            <p>The AI’s change is in.</p>
                            <button
                                type="button"
                                className="create-button"
                                disabled={locked}
                                onClick={() => act("undo")}
                            >
                                <Undo2 size={15} aria-hidden="true" />
                                Undo
                            </button>
                        </div>
                    )}
                    <div className="create-wish">
                        {!!shots && (
                            <label>
                                Where
                                <select
                                    value={shot}
                                    disabled={locked}
                                    onChange={(e) => setShot(e.target.value)}
                                >
                                    <option value="">All shots</option>
                                    {Array.from({ length: shots }, (_, i) => (
                                        <option key={i} value={i}>
                                            Shot {i + 1}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        )}
                        <label>
                            What should change?
                            <textarea
                                name={"ask_" + task}
                                rows={2}
                                maxLength={2000}
                                placeholder={text.hint}
                                value={wish}
                                disabled={locked}
                                onChange={(e) => setWish(e.target.value)}
                            />
                        </label>
                    </div>
                    <div className="create-ask-go">
                        {text.ideas.map((idea) => (
                            <button
                                key={idea}
                                type="button"
                                className="create-idea-chip"
                                disabled={locked}
                                onClick={() => setWish(idea)}
                            >
                                {idea}
                            </button>
                        ))}
                        <button
                            type="button"
                            className="create-button create-ask-run"
                            disabled={locked || needed}
                            onClick={() =>
                                ask(
                                    task,
                                    wish.trim(),
                                    shot === "" ? undefined : [Number(shot)],
                                )
                            }
                        >
                            {text.go}
                        </button>
                    </div>
                    {note && <p className="create-note">{note}</p>}
                </>
            )}
        </section>
    );
}

/** Who speaks: the free studio voice or ElevenLabs with one of its models. */
export function VoicePicker({
    data,
    narration,
    disabled,
}: {
    data: StepProps["data"];
    narration: Narration;
    disabled: boolean;
}) {
    const { pagePaths } = useStudio();
    const { reason, models } = data.voice;
    return (
        <div className="create-ai">
            <label>
                Voice
                <select
                    name="voice"
                    disabled={disabled}
                    value={narration.voice}
                    onChange={(e) =>
                        narration.set(
                            e.target.value as Narration["voice"],
                            narration.model,
                        )
                    }
                >
                    <option value="studio">Studio voice (basic, free)</option>
                    <option value="elevenlabs" disabled={!!reason}>
                        ElevenLabs{reason && ` (${reason})`}
                    </option>
                </select>
            </label>
            {narration.voice === "elevenlabs" && (
                <label>
                    Voice model
                    <select
                        name="voice_model"
                        disabled={disabled}
                        value={narration.model}
                        onChange={(e) =>
                            narration.set("elevenlabs", e.target.value)
                        }
                    >
                        {models.map((m) => (
                            <option key={m.id} value={m.id}>
                                {m.name}
                            </option>
                        ))}
                    </select>
                </label>
            )}
            <Link href={pagePaths["AI providers"]}>
                {reason ? "Set up ElevenLabs" : "Manage"}
            </Link>
        </div>
    );
}
