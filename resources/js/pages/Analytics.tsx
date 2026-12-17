import { router } from "@inertiajs/react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useStudio } from "../context";
import {
    DeliveryAttribution,
    type Attribution,
} from "../components/DeliveryAttribution";

type Ratio = {
    numerator: number | null;
    denominator: number | null;
    reason: string | null;
    percent: string | null;
};
type Row = {
    id: string;
    project_id: string;
    title: string;
    family: string;
    platform: string;
    route: string;
    distribution: string;
    external_id: string;
    channel: string;
    account: string | null;
    published_at: string;
    report: null | {
        id: string;
        source: string;
        provenance: string;
        requested_minutes: number | null;
        observed_minutes: number;
        observed_at: string;
        fetched_at: string;
    };
    values: Record<string, number | null>;
    missing: string[];
    share_rate: Ratio | null;
    stale: boolean;
    note: string | null;
};
type Definition = {
    key: string;
    version: number;
    label: string;
    meaning: string;
    unit: string;
    kind: string;
    uses: Record<string, boolean>;
};
type Unit = {
    assignment_id: string;
    project_id: string;
    pair: number;
    variant: "A" | "B";
    state: string;
    premise: string | null;
    excluded?: string;
    numerator?: number;
    denominator?: number;
    percent?: string;
    observed_minutes?: number;
    source?: string;
    breakout?: string | null;
    linked: { id: string; distribution: string; note: string }[];
};
type Cost = {
    totals_minor: Record<string, number>;
    accepted_masters: number;
    per_master_minor: Record<string, string> | null;
};
type Evidence = {
    status: string;
    units: Unit[];
    estimate: {
        n: number;
        mean_pp: string | null;
        low_pp: string | null;
        high_pp: string | null;
        min_effect_pp: string;
    };
    coverage: { eligible: number; assigned: number; complete_pairs: number };
    counterexamples: number[];
    outliers: number[];
    excluded: { project_id: string; variant: string; reason: string }[];
    cost: {
        A: Cost;
        B: Cost;
        ceiling: {
            currency: string;
            limit_minor: number;
            spent_minor: number;
            breached: boolean;
        };
    };
};
type Experiment = {
    id: string;
    template?: boolean;
    key: string;
    revision: number;
    question: string;
    variants: { A: string; B: string };
    primary_metric: string;
    observation_minutes: number;
    min_effect_bp: number;
    duration_min_ms: number;
    duration_max_ms: number;
    market: string;
    matching: string[];
    stop_rules: string[];
    state: string;
    stop_reason: string | null;
    decision_on: string;
    frozen_digest: string;
    baseline: {
        count: number;
        exploratory: boolean;
        median_percent: string | null;
    };
    evidence: Evidence;
};
type Recommendation = {
    id: string;
    experiment_id: string;
    proposed_change: string;
    audience: string;
    alternative: string;
    confidence: string;
    review_on: string;
    rollback_version_id: string;
    state: string;
    decision_reason: string | null;
    evidence: {
        experiments: string[];
        assignments: string[];
        reports: string[];
    };
    effect: {
        status: string;
        instruction: string;
        mean_pp: string | null;
        low_pp: string | null;
        high_pp: string | null;
        replication: string | null;
        evidence_deleted?: boolean;
    };
    monitor: null | {
        observations: number;
        median_percent: string | null;
        floor_percent: string | null;
        regression: boolean;
        restore: string | null;
    };
};
type Strategy = {
    id: string;
    version: number;
    instructions: Record<string, string>;
    recommendation_id: string | null;
    restored_from_id: string | null;
    note: string;
    created_at: string;
};
export type AnalyticsData = {
    attribution: Attribution;
    filters: Record<string, string>;
    options: {
        accounts: { id: string; title: string }[];
        platforms: string[];
        families: string[];
        ages: number[];
    };
    definitions: Definition[];
    rows: Row[];
    totals: Record<
        string,
        {
            value: number | null;
            known: number;
            sample: number;
            reason: string | null;
        }
    >;
    summary: {
        publications: number;
        sample: number;
        stale: number;
        last_refresh: string | null;
        missing: Record<string, number>;
        simulated: boolean;
    };
    learning: {
        experiments: Experiment[];
        recommendations: Recommendation[];
        strategies: Strategy[];
        fresh: { id: string; premise: string }[];
        accounts: { id: string; title: string; external_id: string }[];
        min_pairs: number;
        checkpoints: number[];
        instructions: string[];
        today: string;
    };
};

const full = new Intl.NumberFormat("en");
const utc = (s: string) =>
    new Date(s.replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? "" : "Z"));
const when = (s: string | null) =>
    s
        ? utc(s).toLocaleString("en-GB", {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
          })
        : "—";
export const age = (m: number | null) =>
    m === null
        ? "Any age"
        : m < 60
          ? `${m} min`
          : m < 4320 || m % 1440
            ? `${Math.floor(m / 60)} h`
            : `${m / 1440} d`;
const count = (v: number | null | undefined) =>
    v === null || v === undefined ? "Unknown" : full.format(v);
const money = (minor: number, currency: string) =>
    `${currency} ${(minor / 100).toFixed(2)}`;
const statusText: Record<string, string> = {
    no_evidence: "No eligible pairs yet",
    exploratory: "Exploratory pilot",
    actionable: "Actionable",
    not_worthwhile: "Below the worthwhile change",
    inconclusive: "Inconclusive",
};
const sourceText = (s: string, simulated: boolean) =>
    s === "owner_reported"
        ? "Owner reported"
        : "YouTube Analytics" + (simulated ? " (simulated)" : "");
const owner = [
    "starts",
    "engaged_views",
    "qualifying_views",
    "likes",
    "comments",
    "shares",
    "subscribers_gained",
];

function useSend() {
    const { brand } = useStudio();
    const [busy, setBusy] = useState(false);
    const send = (
        url: string,
        data: Record<string, unknown> = {},
        method: "post" | "delete" = "post",
    ) => {
        setBusy(true);
        router[method](url, { ...data, brand_id: brand.id } as never, {
            preserveScroll: true,
            onFinish: () => setBusy(false),
        });
    };
    return { busy, send };
}
const fields = (e: FormEvent<HTMLFormElement>) =>
    Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;

function Section({
    title,
    children,
    aside,
}: {
    title: string;
    children: ReactNode;
    aside?: ReactNode;
}) {
    const id = useId();
    return (
        <section className="panel insights-section" aria-labelledby={id}>
            <div className="spread">
                <h2 id={id}>{title}</h2>
                {aside}
            </div>
            {children}
        </section>
    );
}

function Filters({ data }: { data: AnalyticsData }) {
    const f = data.filters;
    return (
        <form
            className="insights-filters"
            method="get"
            action="/analytics"
            onSubmit={(e) => {
                e.preventDefault();
                const query = Object.fromEntries(
                    Object.entries(fields(e)).filter(([, v]) => v !== ""),
                );
                router.get(
                    "/analytics",
                    query,
                    { preserveScroll: true },
                );
            }}
        >
            <label>
                Account
                <select name="account" defaultValue={f.account ?? ""}>
                    <option value="">All accounts</option>
                    {data.options.accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                            {a.title}
                        </option>
                    ))}
                </select>
            </label>
            <label>
                Family
                <select name="family" defaultValue={f.family ?? ""}>
                    <option value="">All families</option>
                    {data.options.families.map((x) => (
                        <option key={x}>{x}</option>
                    ))}
                </select>
            </label>
            <label>
                Age
                <select name="age" defaultValue={f.age ?? ""}>
                    <option value="">Latest report</option>
                    {data.options.ages.map((m) => (
                        <option key={m} value={m}>
                            {age(m)}
                        </option>
                    ))}
                </select>
            </label>
            <label>
                Published from
                <input type="date" name="from" defaultValue={f.from ?? ""} />
            </label>
            <label>
                to
                <input type="date" name="to" defaultValue={f.to ?? ""} />
            </label>
            <button className="primary">Apply</button>
        </form>
    );
}

function OwnerReport({
    rows,
    definitions,
    ages,
}: {
    rows: Row[];
    definitions: Definition[];
    ages: number[];
}) {
    const { busy, send } = useSend();
    const [selected, select] = useState(rows[0].id);
    const row = rows.find((r) => r.id === selected) ?? rows[0];
    // Dictionary order, not database order.
    const reportable = owner
        .map((key) => definitions.find((d) => d.key === key))
        .filter((d): d is Definition => d !== undefined);
    return (
        <details className="insights-report">
            <summary>Record owner-reported counts</summary>
            <form
                method="post"
                action={`/v1/publications/${row.id}/reports`}
                onSubmit={(e) => {
                    e.preventDefault();
                    const v = fields(e);
                    const observed = new Date(v.observed_at).toISOString();
                    const metrics = Object.fromEntries(
                        reportable.map((d) => [
                            d.key,
                            v[d.key] === "" ? null : Number(v[d.key]),
                        ]),
                    );
                    send(e.currentTarget.action, {
                        video_id: row.external_id,
                        channel_id: row.channel,
                        period_start: utc(row.published_at).toISOString(),
                        period_end: observed,
                        observed_at: observed,
                        requested_minutes:
                            v.requested_minutes === ""
                                ? null
                                : Number(v.requested_minutes),
                        provenance: v.provenance,
                        metrics,
                    });
                }}
            >
                <p>
                    Cumulative counts since publication, copied from YouTube
                    Studio. Leave a field empty when Studio does not show it.
                </p>
                <label>
                    Release
                    <select
                        name="publication"
                        value={row.id}
                        onChange={(e) => select(e.target.value)}
                    >
                        {rows.map((r) => (
                            <option key={r.id} value={r.id}>
                                {r.title} · {r.account ?? r.channel} ·{" "}
                                {when(r.published_at)}
                            </option>
                        ))}
                    </select>
                </label>
                <div className="insights-fields">
                    <label>
                        Observed at
                        <input
                            type="datetime-local"
                            name="observed_at"
                            required
                        />
                    </label>
                    <label>
                        Checkpoint
                        <select name="requested_minutes" defaultValue="">
                            <option value="">None</option>
                            {ages.map((m) => (
                                <option key={m} value={m}>
                                    {age(m)}
                                </option>
                            ))}
                        </select>
                    </label>
                    {reportable.map((d) => (
                        <label key={d.key}>
                            {d.label}
                            <input
                                type="number"
                                name={d.key}
                                min={0}
                                step={1}
                                inputMode="numeric"
                            />
                        </label>
                    ))}
                </div>
                <label>
                    Where these numbers came from
                    <input
                        name="provenance"
                        required
                        minLength={8}
                        maxLength={300}
                        placeholder="YouTube Studio, Analytics tab, Advanced mode"
                    />
                </label>
                <button className="primary" disabled={busy}>
                    Save report
                </button>
            </form>
        </details>
    );
}

function Releases({ data }: { data: AnalyticsData }) {
    const { busy, send } = useSend();
    const { summary } = data;
    const id = useId();
    const cols = [
        "Release",
        "Report",
        "Public starts",
        "Engaged views",
        "Qualifying views",
        "Shares",
        "Share rate",
        "Missing",
    ];
    return (
        <Section
            title="Releases"
            aside={
                <button
                    className="primary"
                    disabled={busy}
                    onClick={() => send("/v1/metrics/collect")}
                >
                    Refresh due metrics
                </button>
            }
        >
            <p className="insights-summary">
                {summary.publications} releases · {summary.sample} with a report
                · {summary.stale} stale · last refresh{" "}
                {when(summary.last_refresh)}
                {summary.simulated &&
                    " · API reports come from the simulated YouTube server"}
            </p>
            {data.rows.length === 0 ? (
                <p>
                    No confirmed release matches. Metrics appear after a release
                    is confirmed.
                </p>
            ) : (
                <div
                    className="insights-table"
                    role="region"
                    aria-labelledby={id}
                    tabIndex={0}
                >
                    <table
                        style={Object.fromEntries(
                            cols.map((c, i) => [`--label-${i + 1}`, `"${c}"`]),
                        )}
                    >
                        <caption id={id}>
                            Cumulative counts per release. Unknown is not zero.
                        </caption>
                        <thead>
                            <tr>
                                {cols.map((c) => (
                                    <th key={c} scope="col">
                                        {c}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {data.rows.map((r) => (
                                <tr
                                    key={r.id}
                                    data-stale={r.stale || undefined}
                                >
                                    <th scope="row">
                                        <span>{r.title}</span>
                                        <small>
                                            {r.family} ·{" "}
                                            {r.account ?? r.channel} ·{" "}
                                            {r.distribution} · published{" "}
                                            {when(r.published_at)}
                                        </small>
                                    </th>
                                    <td>
                                        {r.report ? (
                                            <>
                                                {sourceText(
                                                    r.report.source,
                                                    summary.simulated,
                                                )}
                                                <small>
                                                    at{" "}
                                                    {age(
                                                        r.report
                                                            .observed_minutes,
                                                    )}
                                                    {r.report
                                                        .requested_minutes !==
                                                        null &&
                                                        ` for ${age(r.report.requested_minutes)}`}{" "}
                                                    · fetched{" "}
                                                    {when(r.report.fetched_at)}
                                                </small>
                                                {r.stale && (
                                                    <small className="insights-flag">
                                                        Stale. {r.note}
                                                    </small>
                                                )}
                                            </>
                                        ) : (
                                            <small>
                                                {r.note ?? "No report yet"}
                                            </small>
                                        )}
                                    </td>
                                    <td>
                                        {r.report
                                            ? count(r.values.starts)
                                            : "—"}
                                    </td>
                                    <td>
                                        {r.report
                                            ? count(r.values.engaged_views)
                                            : "—"}
                                    </td>
                                    <td>
                                        {r.report
                                            ? count(r.values.qualifying_views)
                                            : "—"}
                                    </td>
                                    <td>
                                        {r.report
                                            ? count(r.values.shares)
                                            : "—"}
                                    </td>
                                    <td>
                                        {r.share_rate?.percent ? (
                                            `${r.share_rate.percent}%`
                                        ) : r.share_rate ? (
                                            <small>
                                                Unknown: {r.share_rate.reason}
                                            </small>
                                        ) : (
                                            "—"
                                        )}
                                    </td>
                                    <td>
                                        {r.missing.length ? (
                                            <small>
                                                {r.missing
                                                    .map(
                                                        (k) =>
                                                            data.definitions.find(
                                                                (d) =>
                                                                    d.key === k,
                                                            )?.label ?? k,
                                                    )
                                                    .join(", ")}
                                            </small>
                                        ) : (
                                            "—"
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {data.rows.length > 0 && (
                <OwnerReport
                    rows={data.rows}
                    definitions={data.definitions}
                    ages={data.options.ages}
                />
            )}
        </Section>
    );
}

function Register({ learning }: { learning: AnalyticsData["learning"] }) {
    const { busy, send } = useSend();
    const lines = (s: string) =>
        s
            .split("\n")
            .map((x) => x.trim())
            .filter(Boolean);
    if (!learning.accounts.length)
        return (
            <p>
                Connect a YouTube channel in Accounts before registering an
                experiment.
            </p>
        );
    return (
        <details className="insights-register">
            <summary>Register a hypothesis</summary>
            <form
                method="post"
                action="/v1/experiments"
                onSubmit={(e) => {
                    e.preventDefault();
                    const v = fields(e);
                    send(e.currentTarget.action, {
                        key: v.key,
                        question: v.question,
                        variants: { A: v.variant_a, B: v.variant_b },
                        primary_metric: "share_rate",
                        account_id: v.account_id,
                        duration_min_ms: Math.round(
                            Number(v.duration_min) * 1000,
                        ),
                        duration_max_ms: Math.round(
                            Number(v.duration_max) * 1000,
                        ),
                        matching: lines(v.matching),
                        observation_minutes: Number(v.observation_minutes),
                        min_effect_bp: Math.round(
                            Number(v.min_effect_pp) * 100,
                        ),
                        cost_ceiling_minor: Math.round(
                            Number(v.cost_ceiling) * 100,
                        ),
                        currency: "MYR",
                        stop_rules: lines(v.stop_rules),
                        decision_on: v.decision_on,
                    });
                }}
            >
                <p>
                    Everything here is frozen when you register. A later change
                    creates a new revision.
                </p>
                <div className="insights-fields">
                    <label>
                        Key
                        <input
                            name="key"
                            required
                            pattern="[A-Z][A-Z0-9\-]{0,19}"
                            placeholder="OPEN1"
                        />
                    </label>
                    <label>
                        Account
                        <select name="account_id">
                            {learning.accounts.map((a) => (
                                <option key={a.id} value={a.id}>
                                    {a.title}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
                <label>
                    Question
                    <input
                        name="question"
                        required
                        minLength={10}
                        maxLength={500}
                    />
                </label>
                <div className="insights-fields">
                    <label>
                        Alternative A
                        <input
                            name="variant_a"
                            required
                            maxLength={200}
                            placeholder="Character introduction first"
                        />
                    </label>
                    <label>
                        Alternative B
                        <input
                            name="variant_b"
                            required
                            maxLength={200}
                            placeholder="Action in the first second"
                        />
                    </label>
                    <label>
                        Shortest episode (s)
                        <input
                            type="number"
                            name="duration_min"
                            required
                            min={1}
                            max={600}
                            step="0.1"
                            defaultValue={10}
                        />
                    </label>
                    <label>
                        Longest episode (s)
                        <input
                            type="number"
                            name="duration_max"
                            required
                            min={1}
                            max={600}
                            step="0.1"
                            defaultValue={15}
                        />
                    </label>
                    <label>
                        Outcome: share rate at
                        <select name="observation_minutes" defaultValue={10080}>
                            {learning.checkpoints.map((m) => (
                                <option key={m} value={m}>
                                    {age(m)}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label>
                        Smallest worthwhile change (points)
                        <input
                            type="number"
                            name="min_effect_pp"
                            required
                            min={0.01}
                            max={100}
                            step="0.01"
                            defaultValue={0.1}
                        />
                    </label>
                    <label>
                        Cost ceiling (MYR)
                        <input
                            type="number"
                            name="cost_ceiling"
                            required
                            min={0}
                            step="0.01"
                            defaultValue={50}
                        />
                    </label>
                    <label>
                        Decide on
                        <input
                            type="date"
                            name="decision_on"
                            required
                            min={learning.today}
                        />
                    </label>
                </div>
                <label>
                    Matching rules, one per line
                    <textarea
                        name="matching"
                        rows={2}
                        required
                        defaultValue={
                            "Same template and character version\nPaired by posting slot"
                        }
                    />
                </label>
                <label>
                    Stop rules, one per line
                    <textarea
                        name="stop_rules"
                        rows={2}
                        required
                        defaultValue={"Rights issue\nCost ceiling breached"}
                    />
                </label>
                <button className="primary" disabled={busy}>
                    Register and freeze
                </button>
            </form>
        </details>
    );
}

function ExperimentCard({
    e,
    learning,
}: {
    e: Experiment;
    learning: AnalyticsData["learning"];
}) {
    const { busy, send } = useSend();
    const ev = e.evidence;
    const est = ev.estimate;
    const running = e.state === "registered";
    return (
        <article className="insights-experiment" data-status={ev.status}>
            <div className="spread">
                <h3>
                    {e.key} <small>revision {e.revision}</small>
                </h3>
                <span className="insights-status">
                    {e.state === "registered"
                        ? statusText[ev.status]
                        : e.state === "stopped"
                          ? `Stopped: ${e.stop_reason}`
                          : "Superseded"}
                </span>
            </div>
            <p>{e.question}</p>
            {e.template && (
                <p>
                    Template version test. Scheduled slots are its arms; decide
                    it in the template's refinement history.
                </p>
            )}
            <dl>
                <div>
                    <dt>A</dt>
                    <dd>{e.variants.A}</dd>
                </div>
                <div>
                    <dt>B</dt>
                    <dd>{e.variants.B}</dd>
                </div>
                <div>
                    <dt>Outcome</dt>
                    <dd>Share rate at {age(e.observation_minutes)}</dd>
                </div>
                <div>
                    <dt>B minus A</dt>
                    <dd>
                        {est.mean_pp === null
                            ? "Unknown"
                            : `${est.mean_pp} points`}
                        {est.low_pp !== null &&
                            ` (95% interval ${est.low_pp} to ${est.high_pp})`}
                    </dd>
                </div>
                <div>
                    <dt>Worthwhile change</dt>
                    <dd>{est.min_effect_pp} points</dd>
                </div>
                <div>
                    <dt>Coverage</dt>
                    <dd>
                        {ev.coverage.complete_pairs} complete pairs of{" "}
                        {learning.min_pairs} needed · {ev.coverage.eligible} of{" "}
                        {ev.coverage.assigned} episodes eligible
                    </dd>
                </div>
                <div>
                    <dt>Baseline</dt>
                    <dd>
                        {e.baseline.median_percent === null
                            ? "None"
                            : `${e.baseline.median_percent}% median`}{" "}
                        · {e.baseline.count} releases
                        {e.baseline.exploratory && " · exploratory"}
                    </dd>
                </div>
                <div>
                    <dt>Cost per accepted master</dt>
                    <dd>
                        {(["A", "B"] as const)
                            .map((arm) => {
                                const c = ev.cost[arm];
                                const per = c.per_master_minor
                                    ? Object.entries(c.per_master_minor)
                                          .map(
                                              ([cur, v]) =>
                                                  `${cur} ${(Number(v) / 100).toFixed(2)}`,
                                          )
                                          .join(" + ")
                                    : "no masters";
                                return `${arm}: ${per}`;
                            })
                            .join(" · ")}
                        <small>
                            {money(
                                ev.cost.ceiling.spent_minor,
                                ev.cost.ceiling.currency,
                            )}{" "}
                            of{" "}
                            {money(
                                ev.cost.ceiling.limit_minor,
                                ev.cost.ceiling.currency,
                            )}{" "}
                            ceiling
                            {ev.cost.ceiling.breached && " · ceiling breached"}
                        </small>
                    </dd>
                </div>
            </dl>
            {(ev.counterexamples.length > 0 || ev.outliers.length > 0) && (
                <p className="insights-flag">
                    {ev.counterexamples.length > 0 &&
                        `Counterexamples in pairs ${ev.counterexamples.join(", ")}. `}
                    {ev.outliers.length > 0 &&
                        `Outlying pairs ${ev.outliers.join(", ")}.`}
                </p>
            )}
            <details>
                <summary>
                    Episodes ({ev.units.length})
                    {ev.excluded.length > 0 &&
                        `, ${ev.excluded.length} excluded`}
                </summary>
                <ul className="insights-units">
                    {ev.units.map((u) => (
                        <li key={u.assignment_id}>
                            <b>
                                Pair {u.pair} · {u.variant}
                            </b>{" "}
                            {u.premise}
                            <small>
                                {u.excluded
                                    ? `Excluded: ${u.excluded}`
                                    : `${u.numerator} shares / ${u.denominator} starts = ${u.percent}% at ${age(u.observed_minutes ?? null)}${u.breakout ? ` · ${u.breakout}` : ""}`}
                                {u.linked.map((l) => ` · ${l.note}`).join("")}
                            </small>
                            {running && u.state === "active" && (
                                <button
                                    className="link"
                                    disabled={busy}
                                    onClick={() =>
                                        send(
                                            `/v1/assignments/${u.assignment_id}/withdraw`,
                                            {
                                                reason: "Withdrawn by the owner",
                                            },
                                        )
                                    }
                                >
                                    Withdraw
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            </details>
            {running && (
                <div className="insights-actions">
                    {!e.template && learning.fresh.length > 0 && (
                        <form
                            method="post"
                            action={`/v1/experiments/${e.id}/assignments`}
                            onSubmit={(x) => {
                                x.preventDefault();
                                send(x.currentTarget.action, fields(x));
                            }}
                        >
                            <label>
                                Fresh episode
                                <select name="project_id">
                                    {learning.fresh.map((p) => (
                                        <option key={p.id} value={p.id}>
                                            {p.premise}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <button className="primary" disabled={busy}>
                                Assign
                            </button>
                        </form>
                    )}
                    <form
                        method="post"
                        action={`/v1/experiments/${e.id}/stop`}
                        onSubmit={(x) => {
                            x.preventDefault();
                            send(x.currentTarget.action, fields(x));
                        }}
                    >
                        <label>
                            Stop rule
                            <select name="reason">
                                {e.stop_rules.map((r) => (
                                    <option key={r}>{r}</option>
                                ))}
                            </select>
                        </label>
                        <button className="danger" disabled={busy}>
                            Stop
                        </button>
                    </form>
                </div>
            )}
            {!e.template && ev.status !== "no_evidence" && e.state !== "superseded" && (
                <details className="insights-propose">
                    <summary>Propose a strategy change</summary>
                    <form
                        method="post"
                        action={`/v1/experiments/${e.id}/recommendations`}
                        onSubmit={(x) => {
                            x.preventDefault();
                            send(x.currentTarget.action, fields(x));
                        }}
                    >
                        <div className="insights-fields">
                            <label>
                                Instruction
                                <select name="instruction">
                                    {learning.instructions.map((i) => (
                                        <option key={i}>{i}</option>
                                    ))}
                                </select>
                            </label>
                            <label>
                                Review on
                                <input
                                    type="date"
                                    name="review_on"
                                    required
                                    min={learning.today}
                                />
                            </label>
                        </div>
                        <label>
                            Proposed change
                            <input
                                name="proposed_change"
                                required
                                minLength={5}
                                maxLength={500}
                                defaultValue={e.variants.B}
                            />
                        </label>
                        <label>
                            Applies to
                            <input
                                name="audience"
                                required
                                maxLength={200}
                                defaultValue={`${e.market} audience on this account`}
                            />
                        </label>
                        <label>
                            Alternative explanation
                            <input
                                name="alternative"
                                required
                                minLength={5}
                                maxLength={500}
                            />
                        </label>
                        <button className="primary" disabled={busy}>
                            Create recommendation
                        </button>
                    </form>
                </details>
            )}
        </article>
    );
}

function RecommendationCard({
    r,
    strategies,
    experiments,
}: {
    r: Recommendation;
    strategies: Strategy[];
    experiments: Experiment[];
}) {
    const { busy, send } = useSend();
    const [reason, setReason] = useState("");
    const rollback = strategies.find((s) => s.id === r.rollback_version_id);
    const open = ["proposed", "needs_evidence", "rejected"].includes(r.state);
    const decide = (decision: string) =>
        send(`/v1/recommendations/${r.id}/decision`, { decision, reason });
    return (
        <article className="insights-recommendation" data-state={r.state}>
            <div className="spread">
                <h3>{r.proposed_change}</h3>
                <span className="insights-status">
                    {r.state.replace("_", " ")}
                </span>
            </div>
            <dl>
                <div>
                    <dt>Experiment</dt>
                    <dd>
                        {experiments.find((e) => e.id === r.experiment_id)
                            ?.key ?? "Earlier experiment"}
                    </dd>
                </div>
                <div>
                    <dt>Effect</dt>
                    <dd>
                        {r.effect.mean_pp ?? "Unknown"} points (
                        {statusText[r.effect.status] ?? r.effect.status})
                    </dd>
                </div>
                <div>
                    <dt>Confidence</dt>
                    <dd>
                        {r.confidence}
                        {r.effect.replication
                            ? " · replicated"
                            : " · not replicated"}
                    </dd>
                </div>
                <div>
                    <dt>Evidence</dt>
                    <dd>
                        {r.evidence.reports.length} reports ·{" "}
                        {r.evidence.assignments.length} assignments
                        {r.effect.evidence_deleted &&
                            " · some evidence deleted"}
                    </dd>
                </div>
                <div>
                    <dt>Applies to</dt>
                    <dd>{r.audience}</dd>
                </div>
                <div>
                    <dt>Alternative explanation</dt>
                    <dd>{r.alternative}</dd>
                </div>
                <div>
                    <dt>Review on</dt>
                    <dd>{r.review_on}</dd>
                </div>
                <div>
                    <dt>Rollback target</dt>
                    <dd>Strategy version {rollback?.version ?? "?"}</dd>
                </div>
            </dl>
            {r.monitor && (
                <p className={r.monitor.regression ? "insights-flag" : ""}>
                    Since promotion: {r.monitor.observations} mature releases
                    {r.monitor.median_percent !== null &&
                        `, median ${r.monitor.median_percent}%`}{" "}
                    against a floor of {r.monitor.floor_percent ?? "unknown"}%.
                    {r.monitor.regression &&
                        " Regression: restore the rollback target."}
                </p>
            )}
            {r.monitor?.restore && (
                <button
                    className="danger"
                    disabled={busy}
                    onClick={() =>
                        send(`/v1/strategies/${r.monitor?.restore}/restore`)
                    }
                >
                    Restore version {rollback?.version}
                </button>
            )}
            {open && (
                <div className="insights-decision">
                    <label>
                        Reason for the decision
                        <input
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            minLength={3}
                            maxLength={500}
                        />
                    </label>
                    <div className="row">
                        <button
                            className="primary"
                            disabled={busy || reason.trim().length < 3}
                            onClick={() => decide("accept")}
                        >
                            Accept
                        </button>
                        <button
                            className="link"
                            disabled={busy || reason.trim().length < 3}
                            onClick={() => decide("more_evidence")}
                        >
                            Request more evidence
                        </button>
                        <button
                            className="link"
                            disabled={busy || reason.trim().length < 3}
                            onClick={() => decide("reject")}
                        >
                            Reject
                        </button>
                    </div>
                    <small>
                        Acceptance needs an independent replication and writes a
                        new strategy version. Existing projects are not changed.
                    </small>
                </div>
            )}
        </article>
    );
}

function Strategies({ strategies }: { strategies: Strategy[] }) {
    const { busy, send } = useSend();
    if (!strategies.length)
        return (
            <p>
                No strategy versions yet. Version 1 records the template
                defaults when the first recommendation is made.
            </p>
        );
    const current = strategies[0];
    return (
        <>
            <dl className="insights-strategy">
                {Object.entries(current.instructions).map(([k, v]) => (
                    <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                    </div>
                ))}
            </dl>
            <ol className="insights-versions" reversed>
                {strategies.map((s) => (
                    <li key={s.id}>
                        <b>Version {s.version}</b> {s.note} ·{" "}
                        {when(s.created_at)}
                        {s !== current && (
                            <button
                                className="link"
                                disabled={busy}
                                onClick={() =>
                                    send(`/v1/strategies/${s.id}/restore`)
                                }
                            >
                                Restore as new version
                            </button>
                        )}
                    </li>
                ))}
            </ol>
        </>
    );
}

/** Recorded evidence: releases, their reports and the learning loop. Never example data. */
export function Evidence({ data }: { data: AnalyticsData }) {
    const { learning } = data;
    const current = learning.strategies[0];
    return (
        <div className="insights">
            <Filters data={data} />
            <Releases data={data} />
            <DeliveryAttribution data={data.attribution} />
            <Section
                title="Experiments"
                aside={<small>{learning.experiments.length} registered</small>}
            >
                <Register learning={learning} />
                {learning.experiments.map((e) => (
                    <ExperimentCard key={e.id} e={e} learning={learning} />
                ))}
            </Section>
            <div className="insights-pair">
                <Section title="Recommendations">
                    {learning.recommendations.length === 0 ? (
                        <p>
                            No recommendations yet. Propose one from an
                            experiment with eligible pairs.
                        </p>
                    ) : (
                        learning.recommendations.map((r) => (
                            <RecommendationCard
                                key={r.id}
                                r={r}
                                strategies={learning.strategies}
                                experiments={learning.experiments}
                            />
                        ))
                    )}
                </Section>
                <Section
                    title="Strategy"
                    aside={
                        current && (
                            <small>Version {current.version} in use</small>
                        )
                    }
                >
                    <Strategies strategies={learning.strategies} />
                </Section>
            </div>
        </div>
    );
}
