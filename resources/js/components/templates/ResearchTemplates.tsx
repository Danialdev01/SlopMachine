import { router } from "@inertiajs/react";
import { useState } from "react";
import { useStudio } from "../../context";

type Inference = {
    dimension: string;
    claim: string;
    confidence: number;
    evidence: string[];
    alternative: string | null;
    by: string;
};
export type Analysis = {
    id: string;
    source_id: string;
    version: number;
    basis: "media" | "metadata";
    observed: {
        gaps: string | null;
        duration_ms: number | null;
        shots: number | null;
        first_action_ms: number | null;
        lighting: { key: string } | null;
        pacing: { average_shot_ms: number } | null;
        ending: { matches_first_frame: boolean } | null;
        audio: { onsets_ms: number[] } | null;
    };
    inferred: Inference[];
    narrative: { premise: string };
};
type Premise = {
    character: string;
    action: string;
    location: string;
    payoff: string;
};
export type Template = {
    id: string;
    family_id: string;
    version: number;
    source_id: string;
    hook: string;
    status:
        "pending_review" | "too_similar" | "approved" | "rejected" | "revoked";
    premises: Premise[];
    exclusions: string[];
    audience: string;
    originality: {
        passed: boolean;
        max_similarity: number;
        findings: { candidate: string; against: string; reason: string }[];
    };
    launches: Record<string, { project_id: string }>;
};

const status = {
    pending_review: "Needs review",
    too_similar: "Too similar · held",
    approved: "Approved",
    rejected: "Rejected",
    revoked: "Revoked · reuse stopped",
};
const seconds = (ms: number | null) =>
    ms == null ? "Unknown" : (ms / 1000).toFixed(1) + "s";

function Observed({ a }: { a: Analysis }) {
    const o = a.observed;
    if (a.basis === "metadata") return <p>{o.gaps}</p>;
    return (
        <dl>
            <div>
                <dt>Shots</dt>
                <dd>{o.shots}</dd>
            </div>
            <div>
                <dt>First action</dt>
                <dd>{seconds(o.first_action_ms)}</dd>
            </div>
            <div>
                <dt>Average shot</dt>
                <dd>{seconds(o.pacing?.average_shot_ms ?? null)}</dd>
            </div>
            <div>
                <dt>Lighting</dt>
                <dd>{o.lighting?.key}</dd>
            </div>
            <div>
                <dt>First sound</dt>
                <dd>{seconds(o.audio?.onsets_ms[0] ?? null)}</dd>
            </div>
            <div>
                <dt>Ending</dt>
                <dd>
                    {o.ending?.matches_first_frame
                        ? "Returns to opening"
                        : "Closes"}
                </dd>
            </div>
        </dl>
    );
}

function Review({ t }: { t: Template }) {
    const { brand } = useStudio();
    const [differences, setDifferences] = useState("");
    const [busy, setBusy] = useState(false);
    const send = (decision: "approve" | "reject") => {
        setBusy(true);
        router.post(
            `/v1/templates/${t.id}/review`,
            {
                brand_id: brand.id,
                decision,
                differences,
                permitted_use: "new_original_project",
            },
            { preserveScroll: true, onFinish: () => setBusy(false) },
        );
    };
    return (
        <div className="template-review">
            <label>
                Differences from the reference
                <textarea
                    value={differences}
                    maxLength={1000}
                    rows={2}
                    onChange={(e) => setDifferences(e.target.value)}
                />
            </label>
            <div className="row">
                <button
                    className="primary"
                    disabled={busy || !differences.trim()}
                    onClick={() => send("approve")}
                >
                    Approve for new projects
                </button>
                <button disabled={busy} onClick={() => send("reject")}>
                    Reject
                </button>
            </div>
        </div>
    );
}

/** Analyses and template versions on the Research page (Plan 1 P4 manual flow). */
export function ResearchTemplates() {
    const { research, brand } = useStudio();
    const [busy, setBusy] = useState("");
    if (!research) return null;
    const { analyses, templates, sources } = research;
    if (!analyses.length && !templates.length) return null;
    const title = (id: string) =>
        sources.find((s) => s.id === id)?.title ?? "Removed reference";
    const start = (t: Template, premise: number) => {
        setBusy(t.id + premise);
        router.post(
            `/v1/templates/${t.id}/projects`,
            { brand_id: brand.id, premise, budget_limit_minor: 0 },
            { onFinish: () => setBusy("") },
        );
    };
    return (
        <section className="templates" aria-label="Analyses and templates">
            <h3>Analyses</h3>
            {analyses.map((a) => (
                <article key={a.id} className="panel analysis">
                    <small>
                        {title(a.source_id)} · v{a.version} ·{" "}
                        {a.basis === "media"
                            ? "Measured from media"
                            : "Metadata only"}
                    </small>
                    <p>{a.narrative.premise}</p>
                    <Observed a={a} />
                    {a.inferred.length > 0 && (
                        <details>
                            <summary>
                                {a.inferred.length} inferences with confidence
                            </summary>
                            <ul>
                                {a.inferred.map((i, n) => (
                                    <li key={n}>
                                        <b>{i.dimension}</b> {i.claim} ·{" "}
                                        {i.confidence}% · evidence{" "}
                                        {i.evidence.join(", ")}
                                        {i.alternative && (
                                            <small>
                                                {" "}
                                                Alternative: {i.alternative}
                                            </small>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </details>
                    )}
                </article>
            ))}
            <h3>Templates</h3>
            {templates.map((t) => (
                <article
                    key={t.id}
                    className="panel template"
                    data-status={t.status}
                >
                    <div className="spread">
                        <small>
                            {title(t.source_id)} · v{t.version}
                        </small>
                        <b className="template-status">{status[t.status]}</b>
                    </div>
                    <p>{t.hook}</p>
                    <small>
                        Originality {t.originality.passed ? "passed" : "held"} ·
                        highest similarity{" "}
                        {Math.round(t.originality.max_similarity * 100)}%
                        {t.originality.findings[0] &&
                            ` · ${t.originality.findings[0].reason.replace("_", " ")} against ${t.originality.findings[0].against}`}
                    </small>
                    <ol className="premises">
                        {t.premises.map((p, n) => {
                            const launched = t.launches?.[n];
                            return (
                                <li key={n}>
                                    <span>
                                        {p.character} {p.action} at {p.location}{" "}
                                        and {p.payoff}
                                    </span>
                                    {launched ? (
                                        <a
                                            href={`/projects/${launched.project_id}`}
                                        >
                                            Open project
                                        </a>
                                    ) : (
                                        t.status === "approved" && (
                                            <button
                                                disabled={!!busy}
                                                onClick={() => start(t, n)}
                                            >
                                                Start project
                                            </button>
                                        )
                                    )}
                                </li>
                            );
                        })}
                    </ol>
                    {t.status === "pending_review" && <Review t={t} />}
                </article>
            ))}
        </section>
    );
}
