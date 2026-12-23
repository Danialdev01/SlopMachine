import {
    ORBITAL_LABEL,
    orbitalBeats,
    type FilmPlan,
    type OrbitalWords,
    type Shot,
} from "./types";

type Group = "hook" | "questions" | "win";
/** Which screen words each beat shows. */
const screens: { group: Group | "action" | "keyword"; label: string }[][] = [
    [{ group: "hook", label: "Five TVs, one word each" }],
    [{ group: "questions", label: "Three questions, then the answer" }],
    [
        { group: "win", label: "The claim, then three tools" },
        { group: "action", label: "Call to action" },
    ],
    [{ group: "keyword", label: "Keyword, one letter per TV" }],
];

const lines = (label: string) => label.split("|");
/** Why a screen label does not fit, or null. */
const labelProblem = (label: string, bar: boolean) => {
    const parts = lines(label.trim());
    if (!label.trim()) return "is empty";
    if (parts.length > (bar ? 2 : 1))
        return bar ? 'can break once with "|"' : "stays on one line";
    if (parts.some((p) => !p.trim())) return "has an empty line";
    if (parts.some((p) => p.length > ORBITAL_LABEL))
        return `has a line over ${ORBITAL_LABEL} characters`;
    return null;
};

/** The first thing that stops this Orbital draft from being saved, or null. */
export function orbitalProblem(plan: FilmPlan): string | null {
    const w = plan.words;
    if (!w) return "The draft has no screen words.";
    for (const group of ["hook", "questions", "win"] as const)
        for (const [i, label] of w[group].entries()) {
            const p = labelProblem(label, true);
            if (p) return `${group[0].toUpperCase() + group.slice(1)} ${i + 1} ${p}.`;
        }
    const action = labelProblem(w.action, false);
    if (action) return `The call to action ${action}.`;
    if ([...w.keyword.trim()].length !== 4 || /\s/.test(w.keyword.trim()))
        return "The keyword needs exactly four letters.";
    for (const [i, beat] of orbitalBeats.entries()) {
        const line = plan.shots[i]?.line.trim() ?? "";
        if (!line) return `Line ${i + 1} (${beat.name}) is empty.`;
        if (line.length > beat.chars)
            return `Line ${i + 1} (${beat.name}) is too long for its beat. Shorten it to ${beat.chars} characters.`;
    }
    return null;
}

/** Orbital's Script part: the words on its screens and one spoken line per beat. Pictures and timing are fixed. */
export function OrbitalScript({
    plan,
    set,
    disabled,
}: {
    plan: FilmPlan;
    set: (part: Partial<FilmPlan>) => void;
    disabled: boolean;
}) {
    const words = plan.words as OrbitalWords;
    const setWords = (part: Partial<OrbitalWords>) =>
        set({ words: { ...words, ...part } });
    const setShot = (index: number, part: Partial<Shot>) =>
        set({
            shots: plan.shots.map((s, i) =>
                i === index ? { ...s, ...part } : s,
            ),
        });
    const upper = (v: string) => v.toUpperCase();

    return (
        <fieldset className="create-orbital" disabled={disabled}>
            <legend className="sr-only">Orbital words and lines</legend>
            <p className="create-orbital-intro">
                Orbital's pictures, camera and music stay as they are. You
                write the words on its screens and one spoken line for each
                beat. Labels take up to {ORBITAL_LABEL} characters per line; a{" "}
                <kbd>|</kbd> breaks one onto two lines.
            </p>
            <ol className="create-orbital-beats">
                {orbitalBeats.map((beat, i) => {
                    const shot = plan.shots[i];
                    const length = shot?.line.trim().length ?? 0;
                    return (
                        <li key={beat.name} className="create-orbital-beat">
                            <div className="create-orbital-head">
                                <span aria-hidden="true">{i + 1}</span>
                                <h2 id={`beat-${i}`}>{beat.name}</h2>
                                <small>
                                    {beat.from.toFixed(1)}–{beat.to.toFixed(1)}{" "}
                                    s · {beat.shows}
                                </small>
                            </div>
                            {screens[i].map(({ group, label }) => (
                                <div
                                    key={group}
                                    className="create-orbital-screens"
                                    role="group"
                                    aria-label={label}
                                >
                                    <span>{label}</span>
                                    {group === "action" ? (
                                        <Label
                                            name="Call to action"
                                            value={words.action}
                                            bar={false}
                                            change={(v) =>
                                                setWords({ action: upper(v) })
                                            }
                                        />
                                    ) : group === "keyword" ? (
                                        <div className="create-orbital-keyword">
                                            <input
                                                aria-label="Keyword, four letters"
                                                value={words.keyword}
                                                maxLength={4}
                                                spellCheck={false}
                                                aria-invalid={
                                                    [...words.keyword.trim()]
                                                        .length !== 4 ||
                                                    undefined
                                                }
                                                onChange={(e) =>
                                                    setWords({
                                                        keyword: upper(
                                                            e.target.value.replace(
                                                                /\s/g,
                                                                "",
                                                            ),
                                                        ),
                                                    })
                                                }
                                            />
                                            <ol aria-hidden="true">
                                                {[0, 1, 2, 3].map((n) => (
                                                    <li key={n}>
                                                        {[...words.keyword][n] ??
                                                            ""}
                                                    </li>
                                                ))}
                                            </ol>
                                        </div>
                                    ) : (
                                        <div className="create-orbital-labels">
                                            {words[group].map((value, n) => (
                                                <Label
                                                    key={n}
                                                    name={`${label}: ${n + 1}`}
                                                    value={value}
                                                    bar
                                                    change={(v) =>
                                                        setWords({
                                                            [group]: words[
                                                                group
                                                            ].map((x, k) =>
                                                                k === n
                                                                    ? upper(v)
                                                                    : x,
                                                            ),
                                                        })
                                                    }
                                                />
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ))}
                            <div className="create-orbital-line">
                                <label>
                                    <span>
                                        Spoken line
                                        <small
                                            data-over={
                                                length > beat.chars || undefined
                                            }
                                        >
                                            {length}/{beat.chars}
                                        </small>
                                    </span>
                                    <textarea
                                        rows={beat.chars > 40 ? 2 : 1}
                                        maxLength={200}
                                        value={shot?.line ?? ""}
                                        aria-invalid={
                                            length > beat.chars ||
                                            length === 0 ||
                                            undefined
                                        }
                                        onChange={(e) =>
                                            setShot(i, { line: e.target.value })
                                        }
                                    />
                                </label>
                                <label>
                                    <span>How it is said</span>
                                    <input
                                        maxLength={80}
                                        placeholder="excited, fast"
                                        value={shot?.direction ?? ""}
                                        onChange={(e) =>
                                            setShot(i, {
                                                direction: e.target.value,
                                            })
                                        }
                                    />
                                </label>
                            </div>
                        </li>
                    );
                })}
            </ol>
            <section aria-labelledby="post" className="create-post">
                <h2 id="post">Post text</h2>
                <label>
                    Title
                    <input
                        name="plan_title"
                        required
                        maxLength={100}
                        list="titles"
                        value={plan.title}
                        onChange={(e) => set({ title: e.target.value })}
                    />
                    <datalist id="titles">
                        {plan.titles.map((t) => (
                            <option key={t} value={t} />
                        ))}
                    </datalist>
                </label>
                <label>
                    Caption
                    <textarea
                        name="caption"
                        rows={3}
                        maxLength={1500}
                        value={plan.caption}
                        onChange={(e) => set({ caption: e.target.value })}
                    />
                </label>
                <label>
                    Hashtags
                    <input
                        name="hashtags"
                        value={plan.hashtags.join(" ")}
                        onChange={(e) =>
                            set({ hashtags: e.target.value.split(" ") })
                        }
                    />
                </label>
            </section>
        </fieldset>
    );
}

function Label({
    name,
    value,
    bar,
    change,
}: {
    name: string;
    value: string;
    bar: boolean;
    change: (value: string) => void;
}) {
    const problem = labelProblem(value, bar);
    const longest = Math.max(...lines(value).map((l) => l.length));
    return (
        <label className="create-orbital-label">
            <input
                aria-label={name}
                value={value}
                maxLength={bar ? ORBITAL_LABEL * 2 + 1 : ORBITAL_LABEL}
                spellCheck={false}
                aria-invalid={!!problem || undefined}
                title={problem ? `This label ${problem}.` : undefined}
                onChange={(e) => change(e.target.value)}
            />
            <small data-over={longest > ORBITAL_LABEL || undefined}>
                {longest}/{ORBITAL_LABEL}
            </small>
        </label>
    );
}
