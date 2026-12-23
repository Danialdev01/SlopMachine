import { Check, CircleAlert, Copy } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
    active,
    clock,
    human,
    moment,
    stepNames,
    steps,
    type Job,
    type Step,
} from "./types";

export function Stepper({
    view,
    open,
    go,
}: {
    view: Step;
    /** The furthest step that can be opened. */
    open: Step;
    go: (step: Step) => void;
}) {
    const last = steps.indexOf(open);
    return (
        <nav className="create-steps" aria-label="Video steps">
            <ol>
                {steps.map((step, i) => (
                    <li key={step} data-done={i < last || undefined}>
                        <button
                            type="button"
                            disabled={i > last}
                            aria-current={step === view ? "step" : undefined}
                            onClick={() => go(step)}
                        >
                            <b aria-hidden="true">
                                {i < last && step !== view ? (
                                    <Check size={14} />
                                ) : (
                                    i + 1
                                )}
                            </b>
                            <span>{stepNames[step]}</span>
                        </button>
                    </li>
                ))}
            </ol>
        </nav>
    );
}

export function Problem({
    children,
    action,
}: {
    children: ReactNode;
    action?: ReactNode;
}) {
    return (
        <div className="create-problem" role="alert">
            <CircleAlert size={18} aria-hidden="true" />
            <div>
                {children}
                {typeof children === "string" && /modal.*(token|credential|access denied|permission)/i.test(children) && (
                    <> <a href="/ai-provider">Check Modal connection</a></>
                )}
            </div>
            {action}
        </div>
    );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
    const [result, setResult] = useState("");
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    useEffect(() => () => clearTimeout(timer.current), []);
    const copy = async () => {
        clearTimeout(timer.current);
        try {
            await navigator.clipboard.writeText(text);
            setResult("Copied");
        } catch {
            setResult("Select the text and copy it");
        }
        timer.current = setTimeout(() => setResult(""), 2500);
    };
    return (
        <span className="create-copy">
            <button type="button" className="create-button" onClick={copy}>
                {result === "Copied" ? (
                    <Check size={15} aria-hidden="true" />
                ) : (
                    <Copy size={15} aria-hidden="true" />
                )}
                {label}
            </button>
            <span aria-live="polite">{result}</span>
        </span>
    );
}

function useElapsed(job: Job) {
    const [now, setNow] = useState(() => Date.now());
    const running = active(job);
    useEffect(() => {
        if (!running) return;
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [running]);
    return job.started_at
        ? Math.max(0, (now - moment(job.started_at)) / 1000)
        : 0;
}

/**
 * Where a job stands: its step (2 of 3), an overall percentage that never goes back, live counts and the time
 * left. When the AI cannot report how far it is, the step's estimate from earlier runs is played forward here
 * and stops short of the end until the reply arrives.
 */
export function percentOf(
    job: Job,
    now: number,
): { percent: number | null; estimate: boolean } {
    const p = job.progress;
    if (!p) return { percent: null, estimate: false };
    if (p.estimate) {
        const share = Math.min(
            0.95,
            (now / 1000 - p.estimate.since) / Math.max(1, p.estimate.seconds),
        );
        const played =
            p.estimate.from +
            (p.estimate.to - p.estimate.from) * Math.max(0, share);
        return { percent: Math.max(p.percent ?? 0, played), estimate: true };
    }
    if (typeof p.percent === "number")
        return { percent: p.percent, estimate: false };
    return {
        percent: p.total > 0 ? Math.min(100, (100 * p.done) / p.total) : null,
        estimate: false,
    };
}

export function Progress({
    job,
    title,
    note,
    cancel,
    busy,
}: {
    job: Job;
    title: string;
    note: string;
    cancel: () => void;
    busy: boolean;
}) {
    const elapsed = useElapsed(job);
    const queued = job.state === "queued";
    const p = job.progress;
    const { percent, estimate } = percentOf(job, Date.now());
    const share = percent === null ? null : percent / 100;
    // A writer's share of the bar is a weight, never a measure of render speed.
    const stageSeconds = p?.step_started ? Date.now() / 1000 - p.step_started : 0;
    const left =
        !queued && p && p.done >= 2 && p.total > p.done && stageSeconds >= 10
            ? (stageSeconds * (p.total - p.done)) / p.done
            : null;
    const detail =
        p?.detail ||
        (p && p.total > 0
            ? `${p.done.toLocaleString("en")} of ${p.total.toLocaleString("en")}`
            : "");
    return (
        <section className="create-progress" aria-label={title}>
            <div>
                <h2>
                    {!queued
                        ? title
                        : job.behind
                          ? "Waiting its turn"
                          : "Starting"}
                </h2>
                <p>
                    {!queued
                        ? note
                        : job.behind
                          ? "Another video is using the same account or renderer. This starts by itself when that is done."
                          : "This takes a few seconds."}
                </p>
            </div>
            {!queued && p && (
                <p className="create-progress-step" aria-live="polite">
                    {p.steps && p.steps > 1 && (
                        <span className="create-progress-count">
                            Step {p.index} of {p.steps}
                        </span>
                    )}
                    <strong>{human(p.step)}</strong>
                    {percent !== null && (
                        <span className="create-progress-percent">
                            {Math.floor(percent)}%{estimate && " (estimate)"}
                        </span>
                    )}
                </p>
            )}
            <progress
                aria-label={title}
                {...(share === null || queued ? {} : { value: share, max: 1 })}
            />
            <div className="create-progress-facts">
                <span>{!queued ? detail : ""}</span>
                <span>
                    {job.started_at && clock(elapsed) + " so far"}
                    {left !== null &&
                        " · about " +
                            (left < 90
                                ? "a minute"
                                : Math.round(left / 60) + " minutes") +
                            " left in this step"}
                </span>
                <button
                    type="button"
                    className="create-button"
                    disabled={busy}
                    onClick={cancel}
                >
                    Cancel
                </button>
            </div>
        </section>
    );
}

export function Select({
    label,
    value,
    options,
    set,
}: {
    label: string;
    value: string;
    options: string[] | [string, string][];
    set: (value: string) => void;
}) {
    const list = options.map((o) =>
        Array.isArray(o) ? o : ([o, human(o)] as const),
    );
    return (
        <label>
            {label}
            <select value={value} onChange={(e) => set(e.target.value)}>
                {!list.some(([id]) => id === value) && (
                    <option value={value}>{human(value || "None")}</option>
                )}
                {list.map(([id, name]) => (
                    <option key={id} value={id}>
                        {name}
                    </option>
                ))}
            </select>
        </label>
    );
}
