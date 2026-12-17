import { Link, router, useForm } from '@inertiajs/react'
import { useState } from 'react'
import { useStudio } from './context'
import type { Run } from './types'

/** Integer sen to "RM 1.23" without floating point. */
export function ringgit(minor: number | null | undefined) {
    if (minor === null || minor === undefined) return 'No ceiling'
    const sign = minor < 0 ? '−' : ''
    const abs = Math.abs(minor)
    return `${sign}RM ${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}

const label = (node: string) =>
    node.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase())

const when = (iso: string) =>
    new Date(iso.replace(' ', 'T') + (iso.includes('T') ? '' : 'Z'))
        .toLocaleString('en-GB', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
        })

const active = (run: Run) => ['queued', 'running', 'waiting'].includes(run.state)

function RunDetail({ run }: { run: Run }) {
    const { busy, setBusy } = useStudio()
    const options = {
        preserveScroll: true,
        onStart: () => setBusy(true),
        onFinish: () => setBusy(false),
    }
    return (
        <article className="panel run" aria-label={'Run ' + run.id.slice(0, 8)}>
            <div className="spread">
                <h3>
                    {when(run.created_at)} · {run.model}
                    {run.simulated && <span className="example">Simulated</span>}
                </h3>
                <b data-state={run.state}>{run.state}</b>
            </div>
            <ol className="stages" aria-label="Stages">
                {run.stages.map((s) => (
                    <li key={s.node} data-state={s.state}>
                        {label(s.node)}
                    </li>
                ))}
            </ol>
            <dl className="facts">
                <div>
                    <dt>Stage</dt>
                    <dd>{label(run.stage)}</dd>
                </div>
                <div>
                    <dt>Attempt</dt>
                    <dd>{run.attempt}</dd>
                </div>
                <div>
                    <dt>Wait reason</dt>
                    <dd>{run.wait_reason ? label(run.wait_reason) : 'None'}</dd>
                </div>
                <div>
                    <dt>Latest event</dt>
                    <dd>
                        {run.latest_event
                            ? `${run.latest_event.action} · ${run.latest_event.result}`
                            : 'None'}
                    </dd>
                </div>
                <div>
                    <dt>Reserved</dt>
                    <dd>{ringgit(run.money.reserved_minor)}</dd>
                </div>
                <div>
                    <dt>Settled</dt>
                    <dd>{ringgit(run.money.settled_minor)}</dd>
                </div>
                <div>
                    <dt>Remaining</dt>
                    <dd>{ringgit(run.money.remaining_minor)}</dd>
                </div>
                {run.brief && (
                    <div>
                        <dt>Brief</dt>
                        <dd>
                            {run.brief.state}
                            {run.brief.error && ` · ${run.brief.error.code}`}
                        </dd>
                    </div>
                )}
            </dl>
            <p className="next">
                <strong>Next safe action:</strong> {run.next_action}
            </p>
            {active(run) && (
                <div className="row wrap">
                    {run.wait_reason === 'approval_required' && (
                        <button
                            className="primary"
                            disabled={busy}
                            onClick={() =>
                                router.post(
                                    `/v1/runs/${run.id}/decisions`,
                                    {
                                        decision: 'approve',
                                        node: run.stage,
                                        max_minor: run.attempt_bound_minor,
                                    },
                                    options,
                                )
                            }
                        >
                            Approve one attempt up to{' '}
                            {ringgit(run.attempt_bound_minor)}
                        </button>
                    )}
                    <button
                        className="link danger"
                        disabled={busy}
                        onClick={() =>
                            router.post(
                                `/v1/runs/${run.id}/cancel`,
                                { revision: run.revision, reason: 'Owner cancelled' },
                                options,
                            )
                        }
                    >
                        Cancel run
                    </button>
                </div>
            )}
        </article>
    )
}

function ImportBrief() {
    const form = useForm({ document: '', tool: 'claude' })
    return (
        <details className="import">
            <summary>Import a brief written with Codex, Claude or by hand</summary>
            <form
                onSubmit={(e) => {
                    e.preventDefault()
                    form.post('/v1/briefs', {
                        preserveScroll: true,
                        onSuccess: () => form.reset('document'),
                    })
                }}
            >
                <label>
                    Brief JSON (schema brief.v1)
                    <textarea
                        name="document"
                        rows={6}
                        required
                        value={form.data.document}
                        onChange={(e) => form.setData('document', e.target.value)}
                    />
                </label>
                <label>
                    Written with
                    <select
                        name="tool"
                        value={form.data.tool}
                        onChange={(e) => form.setData('tool', e.target.value)}
                    >
                        <option value="claude">Claude</option>
                        <option value="codex">Codex</option>
                        <option value="handwritten">By hand</option>
                        <option value="other">Other</option>
                    </select>
                </label>
                {form.errors.document && <p role="alert">{form.errors.document}</p>}
                <button className="primary" disabled={form.processing}>
                    Validate and import
                </button>
            </form>
        </details>
    )
}

/** Fixture brief generation through the three roles, with money shown separately. */
export function Runs() {
    const { brand, runs, briefs, busy, setBusy } = useStudio()
    const [model, setModel] = useState('fixture-1')
    return (
        <section className="panel list runs" aria-labelledby="runs-title">
            <h2 id="runs-title">Brief generation</h2>
            <small>
                These demo routes use simulated providers. To create a brief with
                your own tools, open <Link href="/ai-provider">Codex or Claude Code</Link>.
            </small>
            <div className="row wrap">
                <label className="select">
                    <span className="sr-only">Route</span>
                    <select value={model} onChange={(e) => setModel(e.target.value)}>
                        <option value="fixture-1">Free fixture route</option>
                        <option value="fixture-priced">
                            Priced fixture (simulated RM 4)
                        </option>
                    </select>
                </label>
                <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                        router.post(
                            '/v1/runs',
                            {
                                brand_id: brand.id,
                                request_key: crypto.randomUUID(),
                                brief: 'oyen-roti-canai',
                                model,
                            },
                            {
                                preserveScroll: true,
                                onStart: () => setBusy(true),
                                onFinish: () => setBusy(false),
                            },
                        )
                    }
                >
                    Generate Oyen fixture brief
                </button>
            </div>
            {runs.length === 0 ? (
                <small>No runs yet.</small>
            ) : (
                runs.map((r) => <RunDetail key={r.id} run={r} />)
            )}
            <ImportBrief />
            {briefs.length > 0 && (
                <ul className="checks" aria-label="Recent briefs">
                    {briefs.map((b) => (
                        <li className="row" key={b.id}>
                            <span>{when(b.created_at)}</span>
                            <span>{b.origin}</span>
                            <b data-state={b.state}>{b.state}</b>
                            {b.error && (
                                <small>
                                    {b.error.code} at {b.error.field}
                                </small>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}
