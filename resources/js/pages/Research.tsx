import { router } from "@inertiajs/react";
import { useState } from "react";
import { Bookmark, FileText, Film, Plus, X } from "lucide-react";
import { useStudio } from "../context";
import {
    ResearchTemplates,
    type Analysis,
    type Template,
} from "../components/templates/ResearchTemplates";

const dimensions = {
    growth: "Growth percentile",
    fit: "Brand fit",
    history: "Past performance",
    originality: "Originality",
    feasibility: "Feasibility",
    commercial: "Commercial potential",
    saturation: "Saturation",
    reuse: "Reusability",
};
const methods = { bookmark: Bookmark, notes: FileText, upload: Film };
type Method = keyof typeof methods;
type Source = {
    id: string;
    title: string;
    method: Method;
    url: string | null;
    platform: string;
    provenance: string;
    notes: string | null;
    competitor: string | null;
    purpose: string;
    expires_on: string;
    observed_on: string;
    age: number;
    media: null | { width: number; height: number; duration_ms: number };
    snapshot: null | Record<string, number | null>;
};
export type ResearchData = {
    sources: Source[];
    ranking: {
        id: string;
        coverage: number;
        score: number;
        confidence: string;
        discovery: boolean;
    }[];
    analyses: Analysis[];
    templates: Template[];
};
function Intake({ close }: { close: () => void }) {
    const { brand } = useStudio();
    const [method, setMethod] = useState<Method>("bookmark");
    const [measured, measure] = useState(false);
    const [busy, wait] = useState(false);
    const [progress, setProgress] = useState<number>();
    return (
        <form
            className="panel intake"
            aria-labelledby="intake-title"
            action="/v1/research"
            method="post"
            encType="multipart/form-data"
            onSubmit={(e) => {
                e.preventDefault();
                const body = new FormData(e.currentTarget);
                body.set("brand_id", brand.id);
                wait(true);
                router.post("/v1/research", body, {
                    onSuccess: close,
                    onFinish: () => wait(false),
                    onProgress: (p) => setProgress(p?.percentage),
                });
            }}
        >
            <div className="spread">
                <h3 id="intake-title">Add a reference</h3>
                <button
                    type="button"
                    onClick={close}
                    aria-label="Close reference form"
                >
                    <X size={18} />
                </button>
            </div>
            <div className="research-fields">
                <label>
                    Acquisition
                    <select
                        name="method"
                        value={method}
                        onChange={(e) => {
                            setMethod(e.target.value as Method);
                            measure(false);
                        }}
                    >
                        <option value="bookmark">Public link</option>
                        <option value="notes">Owner notes</option>
                        <option value="upload">Authorized MP4</option>
                    </select>
                </label>
                <label>
                    Platform
                    <select name="platform">
                        {[
                            "YouTube",
                            "TikTok",
                            "Instagram",
                            "Facebook",
                            ...(method === "bookmark" ? [] : ["Other"]),
                        ].map((x) => (
                            <option key={x}>{x}</option>
                        ))}
                    </select>
                </label>
            </div>
            <label>
                Title
                <input name="title" required maxLength={120} />
            </label>
            {method === "bookmark" && (
                <>
                    <label>
                        Public post URL
                        <input
                            name="url"
                            type="url"
                            required
                            placeholder="https://…"
                            maxLength={1500}
                        />
                    </label>
                    <small>
                        Links are saved as bookmarks only. To study a clip,
                        provide authorized media or your own notes.
                    </small>
                </>
            )}
            {method === "upload" && (
                <>
                    <label>
                        MP4 · up to 20 MiB, 60 seconds
                        <input
                            type="file"
                            name="clip"
                            accept="video/mp4"
                            required
                        />
                    </label>
                    <label className="research-check">
                        <input
                            type="checkbox"
                            required
                            name="authorized"
                            value="1"
                        />{" "}
                        I can store and analyze this clip.
                    </label>
                </>
            )}
            <label>
                Owner notes
                <textarea
                    name="notes"
                    rows={3}
                    required={method === "notes"}
                    maxLength={3000}
                />
            </label>
            <label>
                Source and permission basis
                <input
                    name="provenance"
                    required
                    maxLength={500}
                    placeholder="Who supplied this and what rights apply?"
                />
            </label>
            <div className="research-fields">
                <label>
                    Observed on
                    <input name="observed_on" type="date" required />
                </label>
                <label>
                    Remove on
                    <input name="expires_on" type="date" required />
                </label>
                <label>
                    Permitted purpose
                    <select name="purpose" key={method + String(measured)}>
                        {method !== "upload" && !measured && (
                            <option value="attribution">
                                Attribution only
                            </option>
                        )}
                        <option value="analysis">Private analysis</option>
                    </select>
                </label>
                <label>
                    Competitor (optional)
                    <input
                        name="competitor"
                        required={measured}
                        maxLength={100}
                    />
                </label>
            </div>
            {method === "bookmark" && (
                <label className="research-check">
                    <input
                        name="verified"
                        type="checkbox"
                        value="1"
                        checked={measured}
                        onChange={(e) => measure(e.target.checked)}
                    />{" "}
                    I verified this public snapshot and can analyze it.
                </label>
            )}
            {measured && (
                <fieldset>
                    <legend>Snapshot evidence</legend>
                    <p>
                        Score observed factors from 0 to 100. Leave unknown
                        values blank.
                    </p>
                    <div className="research-fields">
                        <label>
                            Public views
                            <input
                                name="views"
                                type="number"
                                required
                                min={0}
                            />
                        </label>
                        <label>
                            Production cost (sen)
                            <input type="number" name="cost_minor" min={0} />
                        </label>
                        {Object.entries(dimensions).map(([key, label]) => (
                            <label key={key}>
                                {label}
                                <input
                                    type="number"
                                    name={key}
                                    min={0}
                                    max={100}
                                />
                            </label>
                        ))}
                    </div>
                </fieldset>
            )}
            {busy && progress !== undefined && (
                <progress
                    aria-label="Saving reference"
                    max={100}
                    value={progress}
                />
            )}
            <button className="primary" disabled={busy}>
                Save reference
            </button>
        </form>
    );
}
export function Research() {
    const { research, brand } = useStudio();
    const [open, setOpen] = useState(false);
    const [filter, setFilter] = useState("");
    const [remove, setRemove] = useState("");
    if (!research) return null;
    const { sources, ranking } = research;
    const competitors = Array.from(
        new Set(
            sources.map((s) => s.competitor).filter((x): x is string => !!x),
        ),
    );
    return (
        <div className="research">
            <div className="spread">
                <div>
                    <h2>Reference library</h2>
                    <p>
                        Private to {brand.name}. No training or production
                        rights are granted.
                    </p>
                </div>
                {!open && (
                    <button className="primary" onClick={() => setOpen(true)}>
                        <Plus size={17} />
                        Add reference
                    </button>
                )}
            </div>
            <div className="research-layout">
                {open ? (
                    <Intake close={() => setOpen(false)} />
                ) : (
                    <section aria-label="Saved references">
                        {competitors.length > 0 && (
                            <label>
                                Competitor
                                <select
                                    value={filter}
                                    onChange={(e) => setFilter(e.target.value)}
                                >
                                    <option value="">All competitors</option>
                                    {competitors.map((c) => (
                                        <option key={c}>{c}</option>
                                    ))}
                                </select>
                            </label>
                        )}
                        {!sources.length && (
                            <div className="panel research-empty">
                                <Bookmark size={28} />
                                <h3>Start with one observation</h3>
                                <p>
                                    Save a public link, record what caught your
                                    attention, or add a clip you have permission
                                    to study.
                                </p>
                            </div>
                        )}
                        {sources
                            .filter((s) => !filter || s.competitor === filter)
                            .map((s) => {
                                const Icon = methods[s.method];
                                return (
                                    <article
                                        key={s.id}
                                        className="panel reference"
                                    >
                                        <div className="row">
                                            <Icon size={17} />
                                            <small>
                                                {s.platform} ·{" "}
                                                {s.competitor ?? "Own research"}{" "}
                                                · {s.observed_on}
                                            </small>
                                        </div>
                                        <h3>{s.title}</h3>
                                        {s.url && (
                                            <>
                                                <p>{s.url}</p>
                                                <small>
                                                    Bookmark only. Add a
                                                    permitted upload or owner
                                                    notes for analysis.
                                                </small>
                                            </>
                                        )}
                                        {s.notes && <p>{s.notes}</p>}
                                        {s.media && (
                                            <p>
                                                Private clip · {s.media.width} ×{" "}
                                                {s.media.height} ·{" "}
                                                {s.media.duration_ms / 1000}s
                                            </p>
                                        )}
                                        {s.snapshot && (
                                            <p>
                                                {s.snapshot.views?.toLocaleString()}{" "}
                                                views · Owner-verified snapshot
                                            </p>
                                        )}
                                        <p>{s.provenance}</p>
                                        <div className="spread">
                                            <small>
                                                {s.purpose} · Removed{" "}
                                                {s.expires_on}
                                            </small>
                                            {remove === s.id ? (
                                                <>
                                                    <button
                                                        onClick={() =>
                                                            setRemove("")
                                                        }
                                                    >
                                                        Cancel
                                                    </button>
                                                    <button
                                                        className="danger"
                                                        onClick={() =>
                                                            router.delete(
                                                                "/v1/research/" +
                                                                    s.id,
                                                                {
                                                                    data: {
                                                                        brand_id:
                                                                            brand.id,
                                                                    },
                                                                    onSuccess:
                                                                        () => {
                                                                            setFilter(
                                                                                "",
                                                                            );
                                                                            setRemove(
                                                                                "",
                                                                            );
                                                                        },
                                                                },
                                                            )
                                                        }
                                                    >
                                                        Confirm removal
                                                    </button>
                                                </>
                                            ) : (
                                                <button
                                                    className="link"
                                                    onClick={() =>
                                                        setRemove(s.id)
                                                    }
                                                >
                                                    Remove
                                                </button>
                                            )}
                                        </div>
                                    </article>
                                );
                            })}
                    </section>
                )}
                <section className="panel opportunity">
                    <h3>Opportunity ranking</h3>
                    <p>
                        Only owner-verified public snapshots count. Sparse or
                        stale evidence stays in discovery.
                    </p>
                    {!ranking.length && <small>No scored snapshots yet.</small>}
                    {ranking.map((r) => {
                        const s = sources.find((item) => item.id === r.id)!;
                        const cost = s.snapshot?.cost_minor;
                        const metric = (key: string) =>
                            s.snapshot?.[key] ?? "Unknown";
                        return (
                            <article key={r.id}>
                                <div className="spread">
                                    <strong>{s.competitor}</strong>
                                    <b>{r.score}/100</b>
                                </div>
                                <p>{s.title}</p>
                                <small>
                                    {r.discovery ? "Discovery" : "Ranked"} ·{" "}
                                    {r.coverage}% coverage · {s.age}d old
                                </small>
                                <dl>
                                    {["growth", "saturation", "fit"].map(
                                        (key) => (
                                            <div key={key}>
                                                <dt>
                                                    {
                                                        dimensions[
                                                            key as keyof typeof dimensions
                                                        ]
                                                    }
                                                </dt>
                                                <dd>{metric(key)}</dd>
                                            </div>
                                        ),
                                    )}
                                    <div>
                                        <dt>Production cost</dt>
                                        <dd>
                                            {cost == null
                                                ? "Unknown"
                                                : "RM " +
                                                  Math.floor(cost / 100) +
                                                  "." +
                                                  String(cost % 100).padStart(
                                                      2,
                                                      "0",
                                                  )}
                                        </dd>
                                    </div>
                                </dl>
                                <small>Confidence · {r.confidence}</small>
                            </article>
                        );
                    })}
                </section>
            </div>
            <ResearchTemplates />
        </div>
    );
}
