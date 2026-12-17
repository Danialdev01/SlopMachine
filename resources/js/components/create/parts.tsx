import { Link } from '@inertiajs/react'
import { Check, CircleAlert, Copy } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStudio } from '../../context'
import {
    active,
    clock,
    human,
    moment,
    stepNames,
    steps,
    type CreateData,
    type Job,
    type Step,
} from './types'

export function Stepper({
    view,
    open,
    go,
}: {
    view: Step
    /** The furthest step that can be opened. */
    open: Step
    go: (step: Step) => void
}) {
    const last = steps.indexOf(open)
    return (
        <nav className="create-steps" aria-label="Video steps">
            <ol>
                {steps.map((step, i) => (
                    <li key={step} data-done={i < last || undefined}>
                        <button
                            type="button"
                            disabled={i > last}
                            aria-current={step === view ? 'step' : undefined}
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
    )
}

export function Problem({
    children,
    action,
}: {
    children: ReactNode
    action?: ReactNode
}) {
    return (
        <div className="create-problem" role="alert">
            <CircleAlert size={18} aria-hidden="true" />
            <div>{children}</div>
            {action}
        </div>
    )
}

export function CopyButton({ text, label }: { text: string; label: string }) {
    const [result, setResult] = useState('')
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
    useEffect(() => () => clearTimeout(timer.current), [])
    const copy = async () => {
        clearTimeout(timer.current)
        try {
            await navigator.clipboard.writeText(text)
            setResult('Copied')
        } catch {
            setResult('Select the text and copy it')
        }
        timer.current = setTimeout(() => setResult(''), 2500)
    }
    return (
        <span className="create-copy">
            <button type="button" className="create-button" onClick={copy}>
                {result === 'Copied' ? (
                    <Check size={15} aria-hidden="true" />
                ) : (
                    <Copy size={15} aria-hidden="true" />
                )}
                {label}
            </button>
            <span aria-live="polite">{result}</span>
        </span>
    )
}

function useElapsed(job: Job) {
    const [now, setNow] = useState(() => Date.now())
    const running = active(job)
    useEffect(() => {
        if (!running) return
        const timer = setInterval(() => setNow(Date.now()), 1000)
        return () => clearInterval(timer)
    }, [running])
    return job.started_at
        ? Math.max(0, (now - moment(job.started_at)) / 1000)
        : 0
}

/** Real counts from the worker. Without a total the bar only shows that work goes on. */
export function Progress({
    job,
    title,
    note,
    cancel,
    busy,
}: {
    job: Job
    title: string
    note: string
    cancel: () => void
    busy: boolean
}) {
    const elapsed = useElapsed(job)
    const p = job.progress
    const share = p && p.total > 0 ? Math.min(1, p.done / p.total) : null
    const left =
        share && share > 0.05 && share < 1 && elapsed > 10
            ? (elapsed * (1 - share)) / share
            : null
    return (
        <section className="create-progress" aria-label={title}>
            <div>
                <h2>{job.state === 'queued' ? 'Waiting to start' : title}</h2>
                <p>{note}</p>
            </div>
            <progress
                aria-label={title}
                {...(share === null ? {} : { value: share, max: 1 })}
            />
            <div className="create-progress-facts">
                <span>
                    {p
                        ? human(p.step) +
                          (p.total > 0
                              ? ` · ${p.done.toLocaleString('en')} of ${p.total.toLocaleString('en')}`
                              : '')
                        : 'In the queue'}
                </span>
                <span>
                    {job.started_at && clock(elapsed) + ' so far'}
                    {left !== null &&
                        ' · about ' +
                            (left < 90
                                ? 'a minute'
                                : Math.round(left / 60) + ' minutes') +
                            ' left'}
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
    )
}

export function Select({
    label,
    value,
    options,
    set,
}: {
    label: string
    value: string
    options: string[] | [string, string][]
    set: (value: string) => void
}) {
    const list = options.map((o) =>
        Array.isArray(o) ? o : ([o, human(o)] as const),
    )
    return (
        <label>
            {label}
            <select value={value} onChange={(e) => set(e.target.value)}>
                {!list.some(([id]) => id === value) && (
                    <option value={value}>{human(value || 'None')}</option>
                )}
                {list.map(([id, name]) => (
                    <option key={id} value={id}>
                        {name}
                    </option>
                ))}
            </select>
        </label>
    )
}

export function Voice({ voice }: { voice: CreateData['voice'] }) {
    const { pagePaths } = useStudio()
    return (
        <p className="create-voice">
            Voice: <strong>{voice.name}</strong>
            {voice.reason && (
                <>
                    . {voice.reason}{' '}
                    <Link href={pagePaths['AI providers']}>Voice settings</Link>
                </>
            )}
        </p>
    )
}
