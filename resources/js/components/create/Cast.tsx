import { ImageOff, Palette, Sparkles } from "lucide-react";
import { useState } from "react";
import { usable } from "./Ai";
import { Problem, Progress, Select } from "./parts";
import {
    active,
    human,
    isOrbital,
    jobPart,
    orbitalCast,
    type Cast as Character,
    type FilmPlan,
    type SetNote,
    type Shot,
    type StepProps,
    type Target,
} from "./types";

const key = (s: Pick<Shot, "set" | "time" | "light">) =>
    `${s.set}:${s.time}:${s.light}`;
const setName = (id: string) => human(id.split(":").join(", "));

/**
 * Part 2 of Research and draft: every character, set and object on its own card. Edits go into the plan;
 * the design sheet draws one picture of each, which the video is then drawn from.
 */
export function Cast({
    data,
    film,
    act,
    busy,
    ai,
    ask,
    plan,
    edit,
    save,
    changed,
    template,
}: Pick<StepProps, "data" | "film" | "act" | "busy" | "ai" | "ask"> & {
    plan: FilmPlan;
    edit: (plan: FilmPlan) => void;
    save: (then?: () => void) => void;
    changed: boolean;
    /** The template the designs are drawn with, chosen the same way as for the preview. */
    template: string;
}) {
    const job = film.job;
    const mine = jobPart(job) === "cast" ? job : null;
    const working = active(job);
    const v = data.vocabulary;
    const design = (kind: Target["kind"], id: string) =>
        film.designs.find((d) => d.kind === kind && d.id === id);
    const groups = [...new Set(plan.shots.map(key))];
    const notes = plan.sets ?? [];
    const note = (id: string) =>
        notes.find((n) => key(n) === id)?.description ?? "";
    const setCast = (id: string, part: Partial<Character>) =>
        edit({
            ...plan,
            cast: plan.cast.map((c) => (c.id === id ? { ...c, ...part } : c)),
        });
    const setGroup = (id: string, part: Partial<SetNote>) => {
        const [set, time, light] = id.split(":");
        const next = { set, time, light, description: note(id), ...part };
        edit({
            ...plan,
            shots: plan.shots.map((s) =>
                key(s) === id
                    ? {
                          ...s,
                          set: next.set,
                          time: next.time,
                          light: next.light,
                      }
                    : s,
            ),
            sets: [...notes.filter((n) => key(n) !== id), next].filter((n) =>
                n.description.trim(),
            ),
        });
    };
    const drawn = film.designs.length > 0;
    const stale = film.designs.filter((d) => d.stale).length;
    const locked = busy || working;
    const asking = (target: Target) =>
        mine?.kind === "ask" &&
        mine.target?.kind === target.kind &&
        mine.target.id === target.id;
    const props = { film, ai, data, ask, locked, asking };

    return (
        <div className="create-cast">
            <div className="create-part-head">
                {!(mine && active(mine)) && (
                    <button
                        type="button"
                        className="primary"
                        disabled={locked}
                        onClick={() =>
                            save(() =>
                                film.template === template
                                    ? act("designs")
                                    : act("template", { template }, () =>
                                          act("designs"),
                                      ),
                            )
                        }
                    >
                        <Palette size={17} aria-hidden="true" />
                        {mine?.kind === "designs" && mine.state === "failed" ? "Try again" : !drawn
                            ? "Draw the designs"
                            : stale
                              ? `Redraw ${stale} out of date`
                              : "Redraw the designs"}
                    </button>
                )}
            </div>
            {mine && active(mine) && (
                <Progress
                    job={mine}
                    title={
                        mine.kind === "designs"
                            ? "Drawing the designs"
                            : "Changing it with AI"
                    }
                    note={
                        mine.kind === "designs"
                            ? isOrbital(plan)
                                ? "One picture of each part of the film, with your words. You can leave this page."
                                : "One picture for each character, set and object. You can leave this page."
                            : "Only this item changes. You can leave this page."
                    }
                    cancel={() => act("cancel")}
                    busy={busy}
                />
            )}
            {mine?.state === "failed" && (
                <Problem>{mine.error ?? "This did not work."}</Problem>
            )}
            {changed && drawn && (
                <p className="create-note">
                    Save your changes, then redraw to see them in the designs.
                </p>
            )}

            {isOrbital(plan) ? (
                <section aria-labelledby="cast-orbital">
                    <h3 id="cast-orbital">The fixed cast</h3>
                    <p className="create-note">
                        Orbital's cast and sets don't change. Each picture is
                        drawn from the film with your words on the screens,
                        and is drawn again when those words change.
                    </p>
                    <ul className="create-cards create-orbital-cast">
                        {Object.entries(orbitalCast).map(([id, name]) => (
                            <li key={id} className="create-card">
                                <Picture
                                    design={design("cast", id)}
                                    name={name}
                                />
                                <div className="create-card-body">
                                    <strong>{name}</strong>
                                </div>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : (
            <>
            <section aria-labelledby="cast-people">
                <h3 id="cast-people">Characters</h3>
                <ul className="create-cards">
                    {plan.cast.map((c) => (
                        <li key={c.id} className="create-card">
                            <Picture
                                design={design("cast", c.id)}
                                name={c.name || c.id}
                            />
                            <div className="create-card-body">
                                <div className="create-card-row">
                                    <label>
                                        Name
                                        <input
                                            value={c.name}
                                            maxLength={60}
                                            disabled={locked}
                                            onChange={(e) =>
                                                setCast(c.id, {
                                                    name: e.target.value,
                                                })
                                            }
                                        />
                                    </label>
                                    <label>
                                        Role
                                        <input
                                            value={c.role}
                                            maxLength={120}
                                            disabled={locked}
                                            onChange={(e) =>
                                                setCast(c.id, {
                                                    role: e.target.value,
                                                })
                                            }
                                        />
                                    </label>
                                </div>
                                <label>
                                    Description
                                    <textarea
                                        rows={3}
                                        maxLength={300}
                                        value={c.description ?? ""}
                                        disabled={locked}
                                        placeholder="How they look and behave"
                                        onChange={(e) =>
                                            setCast(c.id, {
                                                description: e.target.value,
                                            })
                                        }
                                    />
                                </label>
                                <details className="create-card-more">
                                    <summary>Look and colours</summary>
                                    <fieldset
                                        className="create-card-grid"
                                        disabled={locked}
                                    >
                                        {(
                                            [
                                                "outfit",
                                                "hat",
                                                "head",
                                                "build",
                                                "hair",
                                                "facial_hair",
                                            ] as const
                                        ).map((k) => (
                                            <Select
                                                key={k}
                                                label={human(k)}
                                                value={c[k]}
                                                options={v[k] ?? []}
                                                set={(value) =>
                                                    setCast(c.id, {
                                                        [k]: value,
                                                    })
                                                }
                                            />
                                        ))}
                                        {(
                                            [
                                                "coat",
                                                "trousers",
                                                "accent",
                                                "hat_color",
                                                "hair_color",
                                            ] as const
                                        ).map((k) => (
                                            <label
                                                key={k}
                                                className="create-color"
                                            >
                                                {human(k)}
                                                <input
                                                    type="color"
                                                    value={(
                                                        c[k] || "#888888"
                                                    ).toLowerCase()}
                                                    onChange={(e) =>
                                                        setCast(c.id, {
                                                            [k]: e.target.value.toUpperCase(),
                                                        })
                                                    }
                                                />
                                            </label>
                                        ))}
                                        <label className="create-check">
                                            <input
                                                type="checkbox"
                                                checked={!!c.glasses}
                                                onChange={(e) =>
                                                    setCast(c.id, {
                                                        glasses:
                                                            e.target.checked,
                                                    })
                                                }
                                            />
                                            Glasses
                                        </label>
                                    </fieldset>
                                </details>
                                <ItemAi
                                    target={{ kind: "cast", id: c.id }}
                                    hint="Make her older, in a red coat"
                                    {...props}
                                />
                            </div>
                        </li>
                    ))}
                </ul>
            </section>

            <section aria-labelledby="cast-sets">
                <h3 id="cast-sets">Sets</h3>
                <ul className="create-cards">
                    {groups.map((id) => {
                        const [set, time, light] = id.split(":");
                        const used = plan.shots.flatMap((s, i) =>
                            key(s) === id ? [i + 1] : [],
                        );
                        return (
                            <li key={id} className="create-card">
                                <Picture
                                    design={design("set", id)}
                                    name={setName(id)}
                                />
                                <div className="create-card-body">
                                    <p className="create-card-meta">
                                        {used.length === 1 ? "Shot " : "Shots "}
                                        {used.join(", ")}
                                    </p>
                                    <fieldset
                                        className="create-card-row"
                                        disabled={locked}
                                    >
                                        <Select
                                            label="Place"
                                            value={set}
                                            options={v.set ?? []}
                                            set={(value) =>
                                                setGroup(id, { set: value })
                                            }
                                        />
                                        <Select
                                            label="Time"
                                            value={time}
                                            options={v.time ?? []}
                                            set={(value) =>
                                                setGroup(id, { time: value })
                                            }
                                        />
                                        <Select
                                            label="Light"
                                            value={light}
                                            options={v.light ?? []}
                                            set={(value) =>
                                                setGroup(id, { light: value })
                                            }
                                        />
                                    </fieldset>
                                    <label>
                                        Description
                                        <textarea
                                            rows={2}
                                            maxLength={300}
                                            value={note(id)}
                                            disabled={locked}
                                            placeholder="What this place looks like"
                                            onChange={(e) =>
                                                setGroup(id, {
                                                    description: e.target.value,
                                                })
                                            }
                                        />
                                    </label>
                                    <ItemAi
                                        target={{ kind: "set", id }}
                                        hint="Make it a busy night market"
                                        {...props}
                                    />
                                </div>
                            </li>
                        );
                    })}
                </ul>
            </section>

            {plan.objects.length > 0 && (
                <section aria-labelledby="cast-objects">
                    <h3 id="cast-objects">Objects</h3>
                    <ul className="create-cards">
                        {plan.objects.map((o) => (
                            <li key={o.id} className="create-card">
                                <Picture
                                    design={design("object", o.id)}
                                    name={o.name || o.id}
                                />
                                <div className="create-card-body">
                                    <label>
                                        Name
                                        <input
                                            value={o.name}
                                            maxLength={60}
                                            disabled={locked}
                                            onChange={(e) =>
                                                edit({
                                                    ...plan,
                                                    objects: plan.objects.map(
                                                        (x) =>
                                                            x.id === o.id
                                                                ? {
                                                                      ...x,
                                                                      name: e
                                                                          .target
                                                                          .value,
                                                                  }
                                                                : x,
                                                    ),
                                                })
                                            }
                                        />
                                    </label>
                                    <ItemAi
                                        target={{ kind: "object", id: o.id }}
                                        hint="Make it look older and rusty"
                                        {...props}
                                    />
                                </div>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
            </>
            )}
        </div>
    );
}

function Picture({
    design,
    name,
}: {
    design?: { url: string; stale: boolean };
    name: string;
}) {
    return (
        <figure className="create-card-picture">
            {design ? (
                <img
                    src={design.url}
                    alt={`Design of ${name}`}
                    loading="lazy"
                />
            ) : (
                <span>
                    <ImageOff size={20} aria-hidden="true" />
                    No design yet
                </span>
            )}
            {design?.stale && <figcaption>Out of date</figcaption>}
        </figure>
    );
}

/** Ask the AI to change only this character, set or object. */
function ItemAi({
    target,
    hint,
    film,
    ai,
    data,
    ask,
    locked,
    asking,
}: {
    target: Target;
    hint: string;
    film: StepProps["film"];
    ai: StepProps["ai"];
    data: StepProps["data"];
    ask: StepProps["ask"];
    locked: boolean;
    asking: (target: Target) => boolean;
}) {
    const [wish, setWish] = useState("");
    const ready = !!usable(data.writers, ai);
    const failed = asking(target) && film.job?.state === "failed";
    const send = () =>
        wish.trim() && ask("look", wish.trim(), undefined, target);
    return (
        <div
            className="create-item-ai"
            role="group"
            aria-label="Change with AI"
        >
            <label>
                <span className="sr-only">Change with AI</span>
                <input
                    value={wish}
                    maxLength={500}
                    placeholder={hint}
                    disabled={locked || !ready}
                    onChange={(e) => setWish(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter") {
                            e.preventDefault();
                            send();
                        }
                    }}
                />
            </label>
            <button
                type="button"
                className="create-button"
                disabled={locked || !ready || !wish.trim()}
                onClick={send}
            >
                <Sparkles size={15} aria-hidden="true" />
                Change with AI
            </button>
            {failed && (
                <small className="create-item-error">{film.job?.error}</small>
            )}
        </div>
    );
}
