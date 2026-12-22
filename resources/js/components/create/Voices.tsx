import { Link } from "@inertiajs/react";
import { Pause, Play, Sparkles } from "lucide-react";
import { useRef, useState } from "react";
import { useStudio } from "../../context";
import { AskAi, usable } from "./Ai";
import { Problem, Progress } from "./parts";
import { active, jobPart, type StepProps } from "./types";

/**
 * Part 3 of Research and draft: who speaks, and in which voice. The AI suggests three ElevenLabs voices
 * for each speaker from the owner's voices and the public library; the owner listens and confirms.
 */
export function Voices({
    data,
    film,
    act,
    busy,
    ai,
    ask,
    narration,
}: Pick<
    StepProps,
    "data" | "film" | "act" | "busy" | "ai" | "ask" | "narration"
>) {
    const { pagePaths } = useStudio();
    const job = film.job;
    const mine =
        jobPart(job) === "voices" && job?.task === "voices" ? job : null;
    const locked = busy || active(job);
    const { reason, models } = data.voice;
    const eleven = narration.voice === "elevenlabs" && !reason;
    const speakers = Object.entries(film.speakers);
    const offered = film.voice_suggestions;
    const [chosen, choose] = useState<Record<string, string>>({});
    const picked = (speaker: string) =>
        chosen[speaker] ??
        film.voices[speaker]?.from ??
        film.voices[speaker]?.voice_id ??
        offered[speaker]?.[0]?.voice_id ??
        "";
    const confirmed = speakers.every(([id]) => {
        const saved = film.voices[id];
        return (
            saved &&
            (saved.from ?? saved.voice_id) === picked(id) &&
            saved.model_id === narration.model
        );
    });
    const complete = speakers.every(([id]) => picked(id));
    const ready = !!usable(data.writers, ai);

    return (
        <div className="create-voices">
            <div className="create-part-head">
                <div>
                    <h2>Voices</h2>
                    <p>
                        {speakers.length > 1
                            ? `${speakers.length} speakers: ${speakers.map(([, name]) => name).join(", ")}. Each gets their own voice.`
                            : "The narrator speaks every line."}
                    </p>
                </div>
            </div>
            <div className="create-ai">
                <label>
                    Voice
                    <select
                        name="voice"
                        disabled={locked}
                        value={narration.voice}
                        onChange={(e) =>
                            narration.set(
                                e.target.value as "studio" | "elevenlabs",
                                narration.model,
                            )
                        }
                    >
                        <option value="elevenlabs" disabled={!!reason}>
                            ElevenLabs{reason && ` (${reason})`}
                        </option>
                        <option value="studio">
                            Studio voice (basic, free)
                        </option>
                    </select>
                </label>
                {eleven && (
                    <label>
                        Voice model
                        <select
                            name="voice_model"
                            disabled={locked}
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

            {!eleven ? (
                <p className="create-note">
                    {speakers.length > 1
                        ? "Each speaker gets a different studio voice. Choose ElevenLabs for natural voices."
                        : "The studio voice is basic. Choose ElevenLabs for a natural voice."}
                </p>
            ) : (
                <>
                    {mine && active(mine) ? (
                        <Progress
                            job={mine}
                            title="Choosing voices"
                            note="The AI listens to nothing: it reads each voice's labels and description and matches them to your speakers."
                            cancel={() => act("cancel")}
                            busy={busy}
                        />
                    ) : (
                        <div className="create-part-action">
                            <button
                                type="button"
                                className={
                                    Object.keys(offered).length
                                        ? "create-button"
                                        : "primary"
                                }
                                disabled={locked || !ready}
                                onClick={() => ask("voices", "")}
                            >
                                <Sparkles size={16} aria-hidden="true" />
                                {Object.keys(offered).length
                                    ? "Suggest again"
                                    : "Suggest voices with AI"}
                            </button>
                            <small>
                                From your ElevenLabs voices and the public
                                library in{" "}
                                {film.language === "ms" ? "Malay" : "English"}.
                                Reading the lists uses no credits.
                            </small>
                        </div>
                    )}
                    {mine?.state === "failed" && (
                        <Problem>
                            {mine.error ?? "Choosing voices failed."}
                        </Problem>
                    )}
                    {speakers.map(([id, name]) => (
                        <fieldset
                            key={id}
                            className="create-speaker"
                            disabled={locked}
                        >
                            <legend>
                                {name}
                                {film.voices[id] && (
                                    <small>
                                        Confirmed: {film.voices[id].name}
                                    </small>
                                )}
                            </legend>
                            {offered[id]?.length ? (
                                <div className="create-voice-options">
                                    {offered[id].map((v, n) => (
                                        <label
                                            key={v.voice_id}
                                            className="create-voice"
                                        >
                                            <input
                                                type="radio"
                                                name={"voice-" + id}
                                                checked={
                                                    picked(id) === v.voice_id
                                                }
                                                onChange={() =>
                                                    choose({
                                                        ...chosen,
                                                        [id]: v.voice_id,
                                                    })
                                                }
                                            />
                                            <span className="create-voice-name">
                                                <strong>{v.name}</strong>
                                                <em>
                                                    {v.source === "account"
                                                        ? "In your account"
                                                        : "Library"}
                                                </em>
                                            </span>
                                            {v.labels && (
                                                <span className="create-voice-labels">
                                                    {v.labels}
                                                </span>
                                            )}
                                            {v.reason && (
                                                <span className="create-voice-reason">
                                                    {v.reason}
                                                </span>
                                            )}
                                            {v.sample && (
                                                <Sample
                                                    src={`/v1/films/${film.id}/voice-sample/${id}/${n}`}
                                                    name={v.name}
                                                />
                                            )}
                                        </label>
                                    ))}
                                </div>
                            ) : (
                                <p className="create-note">
                                    {film.voices[id]
                                        ? "Ask the AI for suggestions to change this voice."
                                        : id === "narrator" &&
                                            speakers.length === 1
                                          ? "Without suggestions, the voice saved in AI providers reads the narration."
                                          : "No suggestions yet."}
                                </p>
                            )}
                        </fieldset>
                    ))}
                    {Object.keys(offered).length > 0 && (
                        <div className="create-part-action">
                            <button
                                type="button"
                                className="create-button"
                                disabled={locked || !complete || confirmed}
                                onClick={() =>
                                    act("voices", {
                                        voices: Object.fromEntries(
                                            speakers.map(([id]) => [
                                                id,
                                                picked(id),
                                            ]),
                                        ),
                                        voice_model: narration.model,
                                    })
                                }
                            >
                                {confirmed
                                    ? "Voices confirmed"
                                    : "Confirm voices"}
                            </button>
                            <small>
                                Library voices are added to your ElevenLabs
                                account when you confirm.
                            </small>
                        </div>
                    )}
                </>
            )}

            <AskAi
                task="voice"
                note={
                    eleven && /v[34]$/.test(narration.model)
                        ? undefined
                        : "Only ElevenLabs v3 and v4 follow voice directions."
                }
                {...{ data, film, act, busy, ai, ask }}
            />
        </div>
    );
}

/** Play one sample. Only one plays at a time on the page. */
function Sample({ src, name }: { src: string; name: string }) {
    const audio = useRef<HTMLAudioElement>(null);
    const [playing, setPlaying] = useState(false);
    return (
        <span className="create-sample">
            <button
                type="button"
                className="create-button"
                aria-label={(playing ? "Pause " : "Play ") + name}
                onClick={(e) => {
                    e.preventDefault();
                    const el = audio.current;
                    if (!el) return;
                    if (el.paused) {
                        document
                            .querySelectorAll("audio")
                            .forEach((a) => a !== el && a.pause());
                        void el.play();
                    } else el.pause();
                }}
            >
                {playing ? (
                    <Pause size={15} aria-hidden="true" />
                ) : (
                    <Play size={15} aria-hidden="true" />
                )}
                {playing ? "Pause" : "Play"}
            </button>
            <audio
                ref={audio}
                src={src}
                preload="none"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
            />
        </span>
    );
}
