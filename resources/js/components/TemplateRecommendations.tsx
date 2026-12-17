import { useCallback, useEffect, useState, type FormEvent } from "react";
import { planApi } from "../planApi";
import { useStudio } from "../context";

type Recommendation = {
    id: string;
    dimension: string;
    metric: string;
    change: { path: string | null; before: unknown; after: unknown };
    rationale: string;
    state: string;
    sample_size: number;
    confidence: string;
    evidence: {
        median: number;
        low: number;
        high: number;
        excluded: { simulated: number; immature: number; unknown: number };
    };
    base_version: number;
    candidate_version: number | null;
    rollback_version: number | null;
    candidate_approved: boolean;
    test_approved: boolean;
    testable: boolean;
    candidate_revision_id: string | null;
    candidate_digest: string | null;
    experiment: null | {
        key: string;
        state: string;
        status: string;
        estimate: {
            n: number;
            mean_pp: string | null;
            low_pp: string | null;
            high_pp: string | null;
        };
        coverage: { complete_pairs: number };
        required_pairs: number;
    };
    active_version: number | null;
    assignments: {
        occurrence_id: string;
        pair: number;
        arm: string;
        state: string;
        publish_at: string;
    }[];
};
type Overview = {
    active_version: number | null;
    required_episodes: number;
    readiness: { metric: string; episodes: number; sufficient: boolean }[];
    current: {
        hook: string;
        language: string;
        parameters: Record<string, [number, number]>;
        topic: { include: string[]; exclude: string[] } | null;
    } | null;
    accounts: { id: string; title: string }[];
    items: Recommendation[];
};

const dimensions: Record<string, string[]> = {
    hook: ["hook"],
    pacing: [
        "parameters.shots",
        "parameters.duration_ms",
        "parameters.hook_ms",
    ],
    language: ["language"],
    topic: ["topic.include", "topic.exclude"],
    posting_time: [],
    cost: [],
};
const words = (s: string) =>
    s.replace("parameters.", "").replaceAll(/[._]/g, " ");
const show = (value: unknown) =>
    Array.isArray(value) ? value.join(", ") : String(value);
const measure = (metric: string, value: number) =>
    metric.endsWith("_bp") ? `${value / 100}%` : String(value);

export function TemplateRecommendations({ familyId }: { familyId: string }) {
    const { brand } = useStudio();
    const [data, setData] = useState<Overview>();
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const url = `/v1/families/${familyId}/recommendations`;
    const load = useCallback(
        () => planApi<Overview>(`${url}?brand_id=${brand.id}`).then(setData),
        [url, brand.id],
    );
    useEffect(() => {
        setData(undefined);
        setError("");
        load().catch(() => setError("Could not load recommendations."));
    }, [load]);

    async function act(path: string, body: Record<string, unknown>) {
        setBusy(true);
        setError("");
        try {
            await planApi(path, { brand_id: brand.id, ...body });
            await load();
            return true;
        } catch (e) {
            setError(e instanceof Error ? e.message : "Not saved.");
            return false;
        } finally {
            setBusy(false);
        }
    }

    return (
        <details className="template-recommendations">
            <summary>
                Recommendations {data && `(${data.items.length})`}
            </summary>
            {error && <p role="alert">{error}</p>}
            {!data ? (
                !error && <p>Loading evidence…</p>
            ) : (
                <>
                    <p>
                        {data.active_version
                            ? `Version ${data.active_version} is active. Testing or accepting never changes it until you approve a new version.`
                            : "Approve a version before collecting recommendations."}
                    </p>
                    {data.active_version && (
                        <Propose
                            data={data}
                            busy={busy}
                            submit={(body) => act(url, body)}
                        />
                    )}
                    {data.items.map((r) => (
                        <Item
                            key={r.id}
                            r={r}
                            busy={busy}
                            act={act}
                            accounts={data.accounts}
                            brand={brand.id}
                        />
                    ))}
                </>
            )}
        </details>
    );
}

function Propose({
    data,
    busy,
    submit,
}: {
    data: Overview;
    busy: boolean;
    submit: (body: Record<string, unknown>) => Promise<boolean>;
}) {
    const [dimension, setDimension] = useState("hook");
    const [chosen, setField] = useState("");
    const [metric, setMetric] = useState("completion_bp");
    const fields = dimensions[dimension];
    const field = fields.includes(chosen) ? chosen : fields[0];
    const ready = data.readiness.find((x) => x.metric === metric);
    const range = field?.startsWith("parameters.");
    const list = field?.startsWith("topic.");

    async function send(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        const f = Object.fromEntries(new FormData(form)) as Record<
            string,
            string
        >;
        const value = range
            ? [Number(f.low), Number(f.high)]
            : list
              ? f.value
                    .split(",")
                    .map((v) => v.trim())
                    .filter(Boolean)
              : f.value;
        const saved = await submit({
            dimension,
            metric,
            field,
            value,
            rationale: f.rationale,
        });
        if (saved) form.reset();
    }

    return (
        <form onSubmit={send}>
            <label>
                Change
                <select
                    value={dimension}
                    onChange={(e) => setDimension(e.target.value)}
                >
                    {Object.keys(dimensions).map((d) => (
                        <option key={d} value={d}>
                            {words(d)}
                        </option>
                    ))}
                </select>
            </label>
            {fields.length > 1 && (
                <label>
                    Setting
                    <select
                        value={field}
                        onChange={(e) => setField(e.target.value)}
                    >
                        {fields.map((x) => (
                            <option key={x} value={x}>
                                {words(x)}
                            </option>
                        ))}
                    </select>
                </label>
            )}
            {range ? (
                <>
                    <label>
                        Lowest
                        <input type="number" name="low" required min={0} />
                    </label>
                    <label>
                        Highest
                        <input type="number" name="high" required min={0} />
                    </label>
                </>
            ) : field === "language" ? (
                <label>
                    New language
                    <select name="value">
                        <option value="ms">Bahasa Melayu</option>
                        <option value="en">English</option>
                    </select>
                </label>
            ) : (
                <label>
                    {list ? "New list, separated by commas" : "Proposed change"}
                    <input name="value" required maxLength={300} />
                </label>
            )}
            <label>
                Evidence metric
                <select
                    value={metric}
                    onChange={(e) => setMetric(e.target.value)}
                >
                    {data.readiness.map((x) => (
                        <option key={x.metric} value={x.metric}>
                            {words(x.metric.replace("_bp", " rate"))}
                        </option>
                    ))}
                </select>
            </label>
            <p data-sufficient={ready?.sufficient}>
                {ready?.sufficient
                    ? `${ready.episodes} episodes have mature real reports.`
                    : `Insufficient data: ${ready?.episodes ?? 0} of ${data.required_episodes} episodes have a mature real report.`}
            </p>
            <label>
                Why
                <textarea
                    name="rationale"
                    required
                    minLength={10}
                    maxLength={500}
                    rows={2}
                />
            </label>
            <button disabled={busy || !ready?.sufficient}>
                Propose recommendation
            </button>
        </form>
    );
}

type Act = (path: string, body: Record<string, unknown>) => Promise<boolean>;

function Item({
    r,
    busy,
    act,
    accounts,
    brand,
}: {
    r: Recommendation;
    busy: boolean;
    act: Act;
    accounts: Overview["accounts"];
    brand: string;
}) {
    const [reason, setReason] = useState("");
    const open = r.state === "proposed";
    const base = `/v1/template-recommendations/${r.id}`;
    const decide = (decision: string) =>
        act(`${base}/decision`, { decision, reason }).then(
            (ok) => ok && setReason(""),
        );
    const pairs = new Set(r.assignments.map((a) => a.pair)).size;
    const test = r.experiment;
    // A side-by-side change is adopted only on paired evidence.
    const proven =
        !r.testable ||
        (!!test && !["no_evidence", "exploratory"].includes(test.status));

    return (
        <article data-state={r.state}>
            <strong>
                {words(r.change.path ?? r.dimension)}: {show(r.change.after)}
            </strong>
            <p>
                {words(r.state)} · {r.sample_size} episodes · {r.confidence}{" "}
                confidence
            </p>
            <p>
                {words(r.metric.replace("_bp", " rate"))} median{" "}
                {measure(r.metric, r.evidence.median)}, range{" "}
                {measure(r.metric, r.evidence.low)} to{" "}
                {measure(r.metric, r.evidence.high)}.{" "}
                {r.evidence.excluded.simulated > 0 &&
                    `${r.evidence.excluded.simulated} simulated ${r.evidence.excluded.simulated === 1 ? "report" : "reports"} left out.`}
            </p>
            <p>{r.rationale}</p>
            {r.candidate_version && (
                <p>
                    Version {r.base_version} → {r.candidate_version} (
                    {r.candidate_approved
                        ? "approved"
                        : r.test_approved
                          ? "approved for testing only"
                          : "needs testing and approval"}
                    )
                    {r.rollback_version &&
                        `; restored as version ${r.rollback_version}`}
                </p>
            )}
            {pairs > 0 && (
                <p>
                    {pairs} episode {pairs === 1 ? "pair" : "pairs"} assigned
                    {r.assignments.some((a) => a.state === "withdrawn") &&
                        "; unproduced slots are back on the active version"}
                </p>
            )}
            {test && (
                <p data-evidence={test.status}>
                    Experiment {test.key}: {words(test.status)},{" "}
                    {test.coverage.complete_pairs} of {test.required_pairs}{" "}
                    pairs.
                    {test.estimate.low_pp !== null &&
                        ` Share rate change ${test.estimate.mean_pp} points (95% interval ${test.estimate.low_pp} to ${test.estimate.high_pp}).`}
                </p>
            )}
            {open && r.testable && !r.candidate_version && (
                <button
                    disabled={busy}
                    onClick={() => act(`${base}/candidate`, {})}
                >
                    Create version B
                </button>
            )}
            {open && r.candidate_version && !r.test_approved && !test && (
                <TestApproval r={r} busy={busy} act={act} brand={brand} />
            )}
            {open && r.test_approved && !test && (
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        act(`${base}/experiment`, {
                            account_id: f.get("account_id"),
                        });
                    }}
                >
                    <label>
                        Register against account
                        <select name="account_id" required>
                            {accounts.map((a) => (
                                <option key={a.id} value={a.id}>
                                    {a.title}
                                </option>
                            ))}
                        </select>
                    </label>
                    <button disabled={busy || !accounts.length}>
                        Start experiment on scheduled episodes
                    </button>
                </form>
            )}
            {(open || r.state === "accepted") && (
                <>
                    <label>
                        Decision reason
                        <input
                            value={reason}
                            maxLength={500}
                            onChange={(e) => setReason(e.target.value)}
                        />
                    </label>
                    {open && !proven && (
                        <p>Accepting needs paired test evidence.</p>
                    )}
                    <div className="ref-row">
                        {open ? (
                            <>
                                <button
                                    disabled={
                                        busy ||
                                        !proven ||
                                        reason.trim().length < 3
                                    }
                                    onClick={() => decide("accept")}
                                >
                                    Accept
                                </button>
                                <button
                                    disabled={busy || reason.trim().length < 3}
                                    onClick={() => decide("reject")}
                                >
                                    Reject
                                </button>
                            </>
                        ) : (
                            <button
                                disabled={busy || reason.trim().length < 3}
                                onClick={() => decide("rollback")}
                            >
                                Roll back
                            </button>
                        )}
                    </div>
                </>
            )}
        </article>
    );
}

/** Version B passes the same full-sample check as a release, without becoming active. */
function TestApproval({
    r,
    busy,
    act,
    brand,
}: {
    r: Recommendation;
    busy: boolean;
    act: Act;
    brand: string;
}) {
    const [error, setError] = useState("");

    async function approve(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError("");
        try {
            const samples = await planApi<
                {
                    id: string;
                    state: string;
                    scope: string;
                    revision_id: string;
                }[]
            >(
                `/v1/templates/${r.candidate_revision_id}/samples?brand_id=${brand}`,
            );
            const sample = samples.find(
                (s) =>
                    s.revision_id === r.candidate_revision_id &&
                    s.scope === "full" &&
                    s.state === "succeeded",
            );
            if (!sample)
                return setError(
                    `Render a full test of version ${r.candidate_version} first.`,
                );
            await act(`/v1/template-recommendations/${r.id}/test-approval`, {
                job_id: sample.id,
                digest: r.candidate_digest,
                confirm: true,
                playback_reviewed: true,
            });
        } catch (e) {
            setError(e instanceof Error ? e.message : "Not saved.");
        }
    }

    return (
        <form onSubmit={approve}>
            <p>
                Confirm original work and render a full test of version{" "}
                {r.candidate_version} in Production approval, then approve it for
                testing here. The active version does not change.
            </p>
            <label>
                <input type="checkbox" required /> I watched the full test of
                version {r.candidate_version}.
            </label>
            {error && <p role="alert">{error}</p>}
            <button disabled={busy}>Approve B for testing</button>
        </form>
    );
}
