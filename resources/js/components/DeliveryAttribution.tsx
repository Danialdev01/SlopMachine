import { router } from "@inertiajs/react";
import { useId, useState, type FormEvent } from "react";
import { useStudio } from "../context";
import { planApi } from "../planApi";

type Total = { known: number; value: number | null };
type Profit = {
    real: boolean;
    reason: string | null;
    text: string;
    currency: string | null;
    value_minor: string | null;
};
type Group = {
    key: string;
    label: string;
    intents: number;
    reported: number;
    simulated: number;
    real: number;
    missing: number;
    totals: Record<string, Total>;
    simulated_totals: Record<string, Total>;
    profit: Profit;
};
type Intent = {
    id: string;
    platform: string;
    destination: string;
    state: string;
    channel: string;
    simulated_release: boolean;
    publish_at: string;
    topic: string | null;
};
type Readiness = Record<
    string,
    {
        label: string;
        simulated: { state: string; reason: string };
        real: { state: string; reason: string };
    }
>;
export type Attribution = {
    dimensions: string[];
    rows: Intent[];
    groups: Record<string, Group[]>;
    total: Group;
    reconciliation: {
        masters: number;
        intents: number;
        unproduced_intents: number;
        manual: number;
        balanced: boolean;
    };
    readiness: Readiness;
};

const full = new Intl.NumberFormat("en");
const number = (t: Total) =>
    t.value === null ? "Unknown" : full.format(t.value);
const plural = (n: number, word: string) =>
    `${n} ${word}${n === 1 ? "" : "s"}`;
const amount = (minor: string, currency: string) => {
    const negative = minor.startsWith("-");
    const digits = minor.replace("-", "").padStart(3, "0");
    return `${negative ? "−" : ""}${currency} ${full.format(BigInt(digits.slice(0, -2)))}.${digits.slice(-2)}`;
};
const words = (s: string) => s.replaceAll("_", " ");

/** Money typed as "12.50" becomes 1250 minor units without floating point. */
const minor = (value: string) => {
    const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
    return match ? Number(match[1] + (match[2] ?? "").padEnd(2, "0")) : NaN;
};

function ProfitCell({ profit }: { profit: Profit }) {
    return (
        <>
            {profit.real && profit.value_minor !== null && profit.currency ? (
                <strong>{amount(profit.value_minor, profit.currency)}</strong>
            ) : (
                <span>No real profit claim</span>
            )}
            <small data-reason={profit.reason ?? "real"}>{profit.text}</small>
        </>
    );
}

export function DeliveryAttribution({ data }: { data: Attribution }) {
    const [dimension, setDimension] = useState(data.dimensions[0]);
    const id = useId();
    const groups = data.groups[dimension] ?? [];
    const r = data.reconciliation;
    const cols = [
        "Group",
        "Releases",
        "Evidence",
        "Views (real)",
        "Views (simulated)",
        "Likes (real)",
        "Profit",
    ];
    const exported = data.rows.filter(
        (x) =>
            x.channel === "export" &&
            x.state === "exported" &&
            !x.simulated_release,
    );
    return (
        <section
            className="panel insights-section attribution"
            aria-labelledby={`${id}-title`}
        >
            <div className="spread">
                <h2 id={`${id}-title`}>Scheduled releases</h2>
                <small data-balanced={r.balanced}>
                    {plural(r.masters, "master")} ·{" "}
                    {plural(r.intents, "delivery intent")} · {r.manual} manual
                    {r.unproduced_intents > 0 &&
                        ` · ${r.unproduced_intents} not produced`}
                    {r.balanced ? " · reconciled" : " · does not reconcile"}
                </small>
            </div>
            {!r.balanced && (
                <p className="insights-flag" role="alert">
                    Masters and delivery intents do not match. Check the
                    occurrences before trusting these totals.
                </p>
            )}
            {r.intents === 0 ? (
                <p>
                    No scheduled release matches. Delivery intents appear after
                    a schedule reserves a topic.
                </p>
            ) : (
                <>
                    <fieldset className="attribution-group">
                        <legend>Group by</legend>
                        {data.dimensions.map((d) => (
                            <label key={d}>
                                <input
                                    type="radio"
                                    name={`${id}-dimension`}
                                    value={d}
                                    checked={dimension === d}
                                    onChange={() => setDimension(d)}
                                />
                                <span>
                                    {d[0].toUpperCase() + d.slice(1)}
                                </span>
                            </label>
                        ))}
                    </fieldset>
                    <div
                        className="insights-table"
                        role="region"
                        aria-labelledby={`${id}-caption`}
                        tabIndex={0}
                    >
                        <table
                            style={Object.fromEntries(
                                cols.map((c, i) => [`--label-${i + 1}`, `"${c}"`]),
                            )}
                        >
                            <caption id={`${id}-caption`}>
                                Releases by {dimension}. Real and simulated
                                numbers are never added together.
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
                                {[...groups, data.total].map((g) => (
                                    <tr
                                        key={g.key}
                                        data-total={g === data.total || undefined}
                                    >
                                        <th scope="row">{g.label}</th>
                                        <td>{g.intents}</td>
                                        <td>
                                            {g.real} real · {g.simulated}{" "}
                                            simulated · {g.missing} missing
                                        </td>
                                        <td>{number(g.totals.views)}</td>
                                        <td>
                                            {number(g.simulated_totals.views)}
                                        </td>
                                        <td>{number(g.totals.likes)}</td>
                                        <td className="attribution-profit">
                                            <ProfitCell profit={g.profit} />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
            {exported.length > 0 && <Report rows={exported} />}
            <details className="attribution-readiness">
                <summary>Platform readiness, simulated and real</summary>
                <ul>
                    {Object.entries(data.readiness).map(([key, p]) => (
                        <li key={key} data-platform={key}>
                            <strong>{p.label}</strong>
                            <span>
                                Simulated: {words(p.simulated.state)}.{" "}
                                {p.simulated.reason}
                            </span>
                            <span>
                                Real: {words(p.real.state)}. {p.real.reason}
                            </span>
                        </li>
                    ))}
                </ul>
            </details>
        </section>
    );
}

function Report({ rows }: { rows: Intent[] }) {
    const { brand } = useStudio();
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<{ error: boolean; text: string }>();

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        const f = Object.fromEntries(new FormData(form)) as Record<
            string,
            string
        >;
        const metrics: Record<string, number> = {};
        for (const key of ["views", "likes", "comments", "shares"])
            if (f[key] !== "") metrics[key] = Number(f[key]);
        if (f.completion !== "") {
            // Percent with two decimals is exactly basis points.
            metrics.completion_bp = minor(f.completion);
            if (!(metrics.completion_bp <= 10000))
                return setMessage({
                    error: true,
                    text: "Enter completion as a percentage from 0 to 100.",
                });
        }
        const body: Record<string, unknown> = {
            brand_id: brand.id,
            source: "owner_reported",
            published_at: new Date(f.published_at).toISOString(),
            observed_at: new Date(f.observed_at).toISOString(),
            provenance: f.provenance,
            metrics,
        };
        for (const key of ["revenue", "cost"] as const) {
            if (f[key] === "") continue;
            const value = minor(f[key]);
            if (Number.isNaN(value))
                return setMessage({
                    error: true,
                    text: `Enter ${key} as an amount such as 12.50.`,
                });
            body[`${key}_minor`] = value;
            body.currency = f.currency;
        }
        setBusy(true);
        setMessage(undefined);
        try {
            const result = await planApi<{ duplicate: boolean }>(
                `/v1/deliveries/${f.delivery}/metrics`,
                body,
            );
            setMessage({
                error: false,
                text: result.duplicate
                    ? "This report was already saved."
                    : "Report saved.",
            });
            form.reset();
            router.reload({ only: ["analytics"] });
        } catch (error) {
            setMessage({
                error: true,
                text: error instanceof Error ? error.message : "Not saved.",
            });
        } finally {
            setBusy(false);
        }
    }

    return (
        <details className="insights-report attribution-report">
            <summary>Report numbers for a release you posted</summary>
            <form onSubmit={submit}>
                <label>
                    Exported release
                    <select name="delivery">
                        {rows.map((r) => (
                            <option key={r.id} value={r.id}>
                                {r.destination} · {r.topic ?? "No topic"}
                            </option>
                        ))}
                    </select>
                </label>
                <div className="insights-fields">
                    <label>
                        Posted at
                        <input type="datetime-local" name="published_at" required />
                    </label>
                    <label>
                        Observed at
                        <input type="datetime-local" name="observed_at" required />
                    </label>
                    {["views", "likes", "comments", "shares"].map((key) => (
                        <label key={key}>
                            {key[0].toUpperCase() + key.slice(1)}
                            <input
                                type="number"
                                name={key}
                                min={0}
                                step={1}
                                inputMode="numeric"
                            />
                        </label>
                    ))}
                    <label>
                        Completion %
                        <input name="completion" inputMode="decimal" />
                    </label>
                    <label>
                        Revenue
                        <input name="revenue" inputMode="decimal" />
                    </label>
                    <label>
                        Cost
                        <input name="cost" inputMode="decimal" />
                    </label>
                    <label>
                        Currency
                        <select name="currency">
                            {["MYR", "USD", "SGD", "IDR"].map((c) => (
                                <option key={c}>{c}</option>
                            ))}
                        </select>
                    </label>
                </div>
                <label>
                    Where these numbers came from
                    <input
                        name="provenance"
                        required
                        minLength={8}
                        maxLength={300}
                        placeholder="TikTok Studio, checked by the owner"
                    />
                </label>
                <button className="primary" disabled={busy}>
                    Save release report
                </button>
                <p
                    aria-live="polite"
                    className={message?.error ? "insights-flag" : undefined}
                >
                    {message?.text}
                </p>
            </form>
        </details>
    );
}
