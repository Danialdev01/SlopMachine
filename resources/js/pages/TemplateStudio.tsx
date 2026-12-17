import { Link, router } from "@inertiajs/react";
import { useEffect, useRef, useState } from "react";
import {
    ArrowLeft,
    Clapperboard,
    MessageCircle,
    PanelsTopLeft,
    SlidersHorizontal,
} from "lucide-react";
import { useStudio } from "../context";
import { planApi } from "../planApi";
import type { FamilyDetail } from "../components/templates/types";
import {
    Inspector,
    type StudioData,
    type Proposal,
} from "../components/refinement/Inspector";
import { Covers } from "../components/refinement/Covers";
import { LearningHistory } from "../components/LearningHistory";
import "../../css/refinement.css";

type Sample = {
    id: string;
    revision_id: string;
    version: number;
    asset_id: string | null;
    scope: string;
    topic: string;
    state: string;
    feedback: string[];
    qa: boolean;
    reuse: {
        silent: boolean;
        final: boolean;
        narration_reused: number[];
        narration_generated: number[];
    };
    cost: {
        currency: string;
        expected_minor: number;
        actual_minor: number | null;
        basis: string;
    };
    runner: string;
    message: string | null;
    loudness: { lufs: number } | null;
};
const panels = [
    ["Preview", Clapperboard],
    ["Chat", MessageCircle],
    ["Scenes", PanelsTopLeft],
    ["Settings", SlidersHorizontal],
] as const;
const processing = (s: Sample) => ["queued", "running"].includes(s.state);
const url = (id: string) => "/v1/plan-assets/" + id;
const money = (currency: string, minor: number) =>
    currency + " " + (minor / 100).toFixed(2);
const list = (scenes: number[]) =>
    scenes.length ? "scene " + scenes.join(", ") : "none";
function Facts({ sample, versioned }: { sample: Sample; versioned: boolean }) {
    const { reuse, cost } = sample;
    return (
        <p className="ref-facts">
            {versioned && `v${sample.version}: `}
            {reuse.silent
                ? "Silent template: no narration."
                : `Narration ${reuse.final ? "" : "(planned) "}reused: ${list(reuse.narration_reused)} · new: ${list(reuse.narration_generated)}.`}{" "}
            {cost.basis === "elevenlabs" || sample.runner === "modal"
                ? `Uses your ${[cost.basis === "elevenlabs" && "ElevenLabs", sample.runner === "modal" && "Modal"].filter(Boolean).join(" and ")} plan.`
                : `Cost ${
                      cost.actual_minor === null
                          ? money(cost.currency, cost.expected_minor) +
                            " expected"
                          : money(cost.currency, cost.actual_minor) + " charged"
                  }.`}
            {sample.loudness && ` Voice ${sample.loudness.lufs} LUFS.`}
            {sample.message && ` ${sample.message}`}
        </p>
    );
}
export function TemplateStudio({ detail }: { detail: FamilyDetail }) {
    const { brand } = useStudio();
    const [panel, setPanel] = useState("Preview");
    const [scene, setScene] = useState(0);
    const [data, setData] = useState<StudioData>();
    const [jobs, setJobs] = useState<Sample[]>([]);
    const [selection, select] = useState("");
    const [comparison, compare] = useState("");
    const time = useRef(0);
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const player = useRef<HTMLVideoElement>(null);
    const id = detail.selected;
    const path = "/v1/templates/" + id + "/";
    const body = { brand_id: brand.id };
    async function run(task: () => Promise<void>) {
        setBusy(true);
        setError("");
        try {
            await task();
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    }
    const read = () => planApi<StudioData>(path + "studio", body);
    const loadJobs = () =>
        planApi<Sample[]>(path + "samples?brand_id=" + brand.id);
    const refresh = async () => setData(await read());
    useEffect(() => {
        let stale = false;
        setError("");
        Promise.all([read(), loadJobs()])
            .then(([studio, samples]) => {
                if (!stale) {
                    setData(studio);
                    setJobs(samples);
                }
            })
            .catch((e) => {
                if (!stale) setError(e.message);
            });
        return () => {
            stale = true;
        };
    }, [id, brand.id]);
    const active = jobs
        .filter(processing)
        .map((j) => j.id)
        .join(",");
    useEffect(() => {
        if (!active) return;
        let stopped = false;
        let timer: number;
        const poll = async () => {
            try {
                await Promise.all(
                    active
                        .split(",")
                        .map((j) => planApi("/v1/template-jobs/" + j)),
                );
                const samples = await loadJobs();
                if (!stopped) setJobs(samples);
            } catch (e) {
                if (!stopped) setError((e as Error).message);
            }
            if (!stopped) timer = window.setTimeout(poll, 4000);
        };
        timer = window.setTimeout(poll, 3000);
        return () => {
            stopped = true;
            window.clearTimeout(timer);
        };
    }, [active, id]);
    function save(action: string, payload: Record<string, unknown>) {
        return planApi(path + action, { ...body, ...payload });
    }
    function propose(p: Proposal) {
        if (!data) return;
        if ("patch" in p && !p.patch.length) {
            setError("Change a setting before requesting a review.");
            return;
        }
        run(async () => {
            await save("refinements", {
                base_digest: data.revision.digest,
                client_turn_id: crypto.randomUUID(),
                ...p,
            });
            setMessage("");
            await refresh();
            setPanel("Chat");
        });
    }
    function openRevision(next: string) {
        router.visit("/templates/" + next + "/refine", {
            preserveState: true,
            preserveScroll: true,
            only: ["templates"],
        });
    }
    const sample =
        jobs.find((j) => j.id === selection) ??
        jobs.find((j) => j.revision_id === id && j.asset_id) ??
        jobs.find((j) => j.asset_id);
    if (!data || data.revision.id !== id)
        return (
            <div>
                <Link href="/templates">Back to templates</Link>
                <p role="status">{error || "Opening editor…"}</p>
            </div>
        );
    const { revision, spec, draft, planner, evidence } = data;
    const turns = data.session?.turns ?? [];
    const pending = turns.filter(
        (t) => t.state === "proposed" && t.base_id === id,
    );
    const src = sample?.asset_id;
    const other = jobs.find(
        (j) => j.id === comparison && j.id !== sample?.id && j.asset_id,
    );
    const label = (j: Sample) =>
        `#${jobs.length - jobs.indexOf(j)} · v${j.version} · ${j.scope} · ${j.topic}`;
    return (
        <div className="ref-editor" data-panel={panel}>
            <div className="ref-heading">
                <Link href={"/templates/" + id} aria-label="Back to history">
                    <ArrowLeft size={18} />
                </Link>
                <h2>{spec.name}</h2>
                <span>
                    v{revision.version} ·{" "}
                    {data.approved ? "Approved" : "Working copy"}
                </span>
            </div>
            {!data.editable && (
                <p>
                    {data.locked_reason}{" "}
                    <Link
                        href={
                            "/templates/" + detail.family.working_id + "/refine"
                        }
                    >
                        Working version
                    </Link>
                </p>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="ref-tabs" role="group" aria-label="Editor panels">
                {panels.map(([name, Icon]) => (
                    <button
                        key={name}
                        type="button"
                        aria-pressed={panel === name}
                        onClick={() => setPanel(name)}
                    >
                        <Icon size={16} />
                        {name}
                    </button>
                ))}
            </div>
            <fieldset disabled={busy} className="ref-layout">
                <section className="ref-chat">
                    <h3>Refinement chat</h3>
                    <small>Local rules · No AI charges</small>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            propose({ message });
                        }}
                    >
                        <label>
                            Describe a change
                            <textarea
                                placeholder={planner.examples[0]}
                                value={message}
                                onChange={(e) => setMessage(e.target.value)}
                                maxLength={500}
                                required
                            />
                        </label>
                        <button
                            className="ref-primary"
                            disabled={!data.editable}
                        >
                            Review changes
                        </button>
                    </form>
                    {pending
                        .slice()
                        .reverse()
                        .map((t) => (
                            <article key={t.id} className="ref-diff">
                                <strong>{t.message || "Direct edits"}</strong>
                                {t.changes.map((c) => (
                                    <p key={c.path}>
                                        {c.path}
                                        <br />
                                        <del>{String(c.before)}</del> →{" "}
                                        {String(c.after)}
                                    </p>
                                ))}
                                {t.ignored?.map((i) => (
                                    <p key={i}>No rule matched “{i}”.</p>
                                ))}
                                {!!t.global.length && <p>Restyle all scenes</p>}
                                {t.scenes.map((s) => (
                                    <small key={s.index}>
                                        Scene {s.index + 1} · {s.status}
                                    </small>
                                ))}
                                <div className="ref-row">
                                    <button
                                        type="button"
                                        className="ref-primary"
                                        onClick={() =>
                                            run(async () => {
                                                const result = (await save(
                                                    "refinements/" +
                                                        t.id +
                                                        "/accept",
                                                    {},
                                                )) as { id: string };
                                                openRevision(result.id);
                                            })
                                        }
                                    >
                                        Accept
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            run(async () => {
                                                await save(
                                                    "refinements/" +
                                                        t.id +
                                                        "/discard",
                                                    {},
                                                );
                                                await refresh();
                                            })
                                        }
                                    >
                                        Discard
                                    </button>
                                </div>
                            </article>
                        ))}
                    <details>
                        <summary>Example requests</summary>
                        {planner.examples.map((m) => (
                            <button
                                key={m}
                                type="button"
                                onClick={() => setMessage(m)}
                            >
                                {m}
                            </button>
                        ))}
                    </details>
                    <details>
                        <summary>Source evidence</summary>
                        <p>
                            {evidence.source?.platform} ·{" "}
                            {evidence.source?.provenance}
                        </p>
                        <small>
                            Permission until {evidence.source?.expires_on}
                        </small>
                        {evidence.items.map((i) => (
                            <p key={i.evidence_key}>
                                {i.kind} · {i.basis}{" "}
                                {i.start_ms != null && i.start_ms / 1000 + "s"}
                            </p>
                        ))}
                    </details>
                    <details>
                        <summary>Version history</summary>
                        {detail.versions.map((v) => (
                            <p key={v.id}>
                                v{v.version} · {v.origin}{" "}
                                {v.working ? (
                                    "(current)"
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            run(async () => {
                                                const result = await planApi<{
                                                    id: string;
                                                }>(
                                                    "/v1/templates/" +
                                                        v.id +
                                                        "/restore",
                                                    {
                                                        ...body,
                                                        base_id:
                                                            detail.family
                                                                .working_id,
                                                    },
                                                );
                                                openRevision(result.id);
                                            })
                                        }
                                    >
                                        Restore as new
                                    </button>
                                )}
                            </p>
                        ))}
                        {turns
                            .filter((t) => t.state !== "proposed")
                            .reverse()
                            .map((t) => (
                                <p key={t.id}>
                                    {t.message || "Direct edits"} · {t.state}
                                </p>
                            ))}
                        <LearningHistory familyId={detail.family.id} />
                    </details>
                </section>
                <section className="ref-preview">
                    <h3>Test preview</h3>
                    <div className={other ? "ref-compare" : undefined}>
                        {src ? (
                            <figure>
                                <video
                                    key={src}
                                    playsInline
                                    controls
                                    ref={player}
                                    preload="metadata"
                                    src={url(src)}
                                    aria-label="Template test"
                                    onTimeUpdate={(e) => {
                                        time.current =
                                            e.currentTarget.currentTime;
                                    }}
                                    onLoadedMetadata={(e) => {
                                        e.currentTarget.currentTime = Math.min(
                                            time.current,
                                            e.currentTarget.duration,
                                        );
                                    }}
                                />
                                {other && (
                                    <figcaption>{label(sample!)}</figcaption>
                                )}
                            </figure>
                        ) : (
                            <div className="ref-empty">
                                <Clapperboard size={34} />
                                <strong>
                                    {sample?.state ?? "No test yet"}
                                </strong>
                                <small>
                                    Render a preview to check motion, captions
                                    and sound.
                                </small>
                            </div>
                        )}
                        {other && (
                            <figure>
                                <video
                                    playsInline
                                    controls
                                    preload="metadata"
                                    src={url(other.asset_id!)}
                                    aria-label="Compared test"
                                />
                                <figcaption>{label(other)}</figcaption>
                            </figure>
                        )}
                    </div>
                    {sample && <Facts sample={sample} versioned={!!other} />}
                    {other && <Facts sample={other} versioned />}
                    {jobs.length > 0 && (
                        <label>
                            Show test
                            <select
                                value={sample?.id ?? ""}
                                onChange={(e) => select(e.target.value)}
                            >
                                <option disabled value="">
                                    Select a test
                                </option>
                                {jobs.map((j) => (
                                    <option key={j.id} value={j.id}>
                                        {label(j)} · {j.state}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    {jobs.filter((j) => j.asset_id).length > 1 && (
                        <label>
                            Compare with
                            <select
                                value={other?.id ?? ""}
                                onChange={(e) => compare(e.target.value)}
                            >
                                <option value="">Nothing</option>
                                {jobs
                                    .filter(
                                        (j) =>
                                            j.asset_id && j.id !== sample?.id,
                                    )
                                    .map((j) => (
                                        <option key={j.id} value={j.id}>
                                            {label(j)}
                                        </option>
                                    ))}
                            </select>
                        </label>
                    )}
                    {jobs.filter(processing).map((j) => (
                        <button
                            type="button"
                            key={j.id}
                            onClick={() =>
                                run(async () => {
                                    await planApi(
                                        "/v1/template-jobs/" + j.id + "/cancel",
                                        body,
                                    );
                                    setJobs(await loadJobs());
                                })
                            }
                        >
                            Cancel {j.scope} test · {j.state}
                        </button>
                    ))}
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            const f = new FormData(e.currentTarget);
                            const scope =
                                (
                                    e.nativeEvent as SubmitEvent
                                ).submitter?.getAttribute("value") ?? "full";
                            run(async () => {
                                const result = (await save("preview", {
                                    digest: revision.digest,
                                    topic: f.get("topic"),
                                    scope,
                                    ...(scope === "scene" ? { scene } : {}),
                                })) as { id: string };
                                select(result.id);
                                setJobs(await loadJobs());
                            });
                        }}
                    >
                        <label>
                            Test topic
                            <input
                                name="topic"
                                defaultValue={data.subject}
                                required
                                minLength={2}
                                maxLength={80}
                            />
                        </label>
                        <small>
                            {data.spec.audio.voice === "licensed_voice"
                                ? "Uses ElevenLabs credits for new lines"
                                : "Local narration · MYR 0.00"}
                        </small>
                        <div className="ref-row">
                            <button className="ref-primary" value="full">
                                Full test
                            </button>
                            <button value="scene">Scene {scene + 1}</button>
                        </div>
                    </form>
                    {sample?.asset_id && (
                        <details key={sample.id}>
                            <summary>
                                Feedback ·{" "}
                                {sample.qa ? "QA passed" : "Check required"}
                            </summary>
                            {sample.feedback.map((note, i) => (
                                <p key={i}>{note}</p>
                            ))}
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    const form = e.currentTarget;
                                    run(async () => {
                                        await planApi(
                                            "/v1/templates/" +
                                                sample.revision_id +
                                                "/feedback",
                                            {
                                                ...body,
                                                message: new FormData(form).get(
                                                    "note",
                                                ),
                                                job_id: sample.id,
                                            },
                                        );
                                        form.reset();
                                        setJobs(await loadJobs());
                                    });
                                }}
                            >
                                <label>
                                    Feedback
                                    <textarea
                                        required
                                        name="note"
                                        maxLength={500}
                                    />
                                </label>
                                <button>Save feedback</button>
                            </form>
                        </details>
                    )}
                </section>
                <section className="ref-scenes">
                    <h3>Scene timeline</h3>
                    {data.checks.length > 0 && (
                        <details className="ref-checks">
                            <summary>
                                {data.checks.length === 1
                                    ? "1 suggestion"
                                    : data.checks.length + " suggestions"}
                            </summary>
                            <ul>
                                {data.checks.map((c, i) => (
                                    <li key={i}>
                                        Scene {c.scene}: {c.message}
                                    </li>
                                ))}
                            </ul>
                        </details>
                    )}
                    {draft.scenes.map((s, i) => (
                        <div className="ref-scene" key={i}>
                            <button
                                type="button"
                                aria-pressed={scene === i}
                                onClick={() => {
                                    setScene(i);
                                    if (
                                        player.current &&
                                        sample?.scope === "full"
                                    )
                                        player.current.currentTime =
                                            s.start_ms / 1000;
                                }}
                            >
                                {i + 1} · {s.beat}{" "}
                                <small>
                                    {s.start_ms / 1000}–{s.end_ms / 1000}s
                                </small>
                            </button>
                            {scene === i && (
                                <form
                                    key={id}
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        propose({
                                            patch: [
                                                {
                                                    op: "set",
                                                    path: "beats." + i,
                                                    value: new FormData(
                                                        e.currentTarget,
                                                    ).get("beat"),
                                                },
                                            ],
                                        });
                                    }}
                                >
                                    <p>{s.narration}</p>
                                    <label>
                                        Scene direction
                                        <input
                                            required
                                            name="beat"
                                            defaultValue={s.beat}
                                        />
                                    </label>
                                    <button disabled={!data.editable}>
                                        Review scene edit
                                    </button>
                                </form>
                            )}
                        </div>
                    ))}
                </section>
                <section className="ref-settings">
                    <fieldset disabled={!data.editable}>
                        <Inspector key={id} data={data} propose={propose} />
                    </fieldset>
                    {data.approved ? (
                        <Covers
                            revision={id}
                            brand={brand.id}
                            run={run}
                            refresh={refresh}
                            cover={data.cover}
                            durationMs={data.approval?.duration_ms}
                        />
                    ) : (
                        data.editable && (
                            <details>
                                <summary>Production approval</summary>
                                {revision.status === "pending_review" ? (
                                    <form
                                        onSubmit={(e) => {
                                            e.preventDefault();
                                            const differences = new FormData(
                                                e.currentTarget,
                                            ).get("differences");
                                            run(async () => {
                                                await save("review", {
                                                    decision: "approve",
                                                    permitted_use:
                                                        "new_original_project",
                                                    differences,
                                                });
                                                await refresh();
                                            });
                                        }}
                                    >
                                        <label>
                                            How does this differ from the
                                            source?
                                            <textarea
                                                required
                                                name="differences"
                                                maxLength={1000}
                                            />
                                        </label>
                                        <button>Confirm original work</button>
                                    </form>
                                ) : revision.status !== "approved" ? (
                                    <p>
                                        Originality unresolved ·{" "}
                                        {revision.status}
                                    </p>
                                ) : sample?.revision_id === id &&
                                  sample.scope === "full" &&
                                  sample.qa &&
                                  sample.asset_id ? (
                                    <form
                                        key={sample.id}
                                        onSubmit={(e) => {
                                            e.preventDefault();
                                            run(async () => {
                                                await save("approve", {
                                                    digest: revision.digest,
                                                    job_id: sample.id,
                                                    confirm: true,
                                                    playback_reviewed: true,
                                                });
                                                await refresh();
                                            });
                                        }}
                                    >
                                        <label>
                                            <input type="checkbox" required /> I
                                            reviewed the full test and approve v
                                            {revision.version} for production.
                                        </label>
                                        <button className="ref-primary">
                                            Approve revision
                                        </button>
                                    </form>
                                ) : (
                                    <p>
                                        Choose a full test of v
                                        {revision.version} that passed QA.
                                    </p>
                                )}
                            </details>
                        )
                    )}
                </section>
            </fieldset>
        </div>
    );
}
