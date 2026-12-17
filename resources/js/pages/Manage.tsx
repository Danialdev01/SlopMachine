import { router, useForm } from '@inertiajs/react'
import { useState } from 'react'
import { Pause, Play, Snowflake } from 'lucide-react'
import type { DeliveryData } from './Delivery'
import { ringgit } from '../Runs'
import { useStudio } from '../context'
import { BrandSettings, SignOut } from '../Identity'

export function YouTubeAccounts({ delivery }: { delivery: DeliveryData }) {
    const { brand, outboundPaused } = useStudio()
    const [busy, setBusy] = useState(false)
    const [leaving, setLeaving] = useState('')
    const [expected, setExpected] = useState('')
    const options = {
        preserveScroll: true,
        onStart: () => setBusy(true),
        onFinish: () => setBusy(false),
    }
    const pending = delivery.connections.filter((c) => c.state === 'pending')
    return (
        <section
            className="panel list accounts"
            aria-labelledby="youtube-heading"
        >
            <div className="spread">
                <h2 id="youtube-heading">Google authorization</h2>
            </div>
            <small>
                {delivery.simulated
                    ? 'Simulated Google server. No request leaves this machine and no real channel is touched.'
                    : delivery.available
                      ? 'Google sign-in. Check the project audit status and quota in the Google Cloud console before relying on uploads.'
                      : 'Google access is not configured. Use the manual hand-off in each project.'}{' '}
                API uploads are{' '}
                <strong>{delivery.api_enabled ? 'enabled' : 'off'}</strong>.
                Public releases are{' '}
                <strong>{delivery.public_allowed ? 'allowed' : 'off'}</strong>.
            </small>
            {pending.map((c) => (
                <div className="row wrap account-confirm" key={c.id}>
                    <div>
                        <b>Confirm this channel before it is bound</b>
                        <p>
                            {c.channel_title} ·{' '}
                            {c.channel_handle ?? 'no handle'}
                            <br />
                            <code>{c.channel_id}</code>
                            <br />
                            Granted: {c.scopes.join(', ')}
                        </p>
                    </div>
                    <button
                        className="primary"
                        type="button"
                        disabled={busy}
                        onClick={() =>
                            router.post(
                                '/v1/accounts/connections/' + c.id + '/confirm',
                                {
                                    brand_id: brand.id,
                                    channel_id: c.channel_id,
                                },
                                options,
                            )
                        }
                    >
                        Bind {c.channel_title}
                    </button>
                </div>
            ))}
            {delivery.accounts.map((a) => (
                <div className="row wrap" key={a.id}>
                    <div>
                        <b>{a.title}</b>
                        <p>
                            {a.handle} · <code>{a.external_id}</code>
                        </p>
                    </div>
                    <small data-state={a.state}>
                        {a.state.replace('_', ' ')}
                    </small>
                    {a.state === 'connected' &&
                        (leaving === a.id ? (
                            <button
                                className="danger"
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                    router.delete('/v1/accounts/' + a.id, {
                                        ...options,
                                        data: { brand_id: brand.id },
                                    })
                                }
                            >
                                Revoke and hold queued releases
                            </button>
                        ) : (
                            <button
                                className="link"
                                type="button"
                                onClick={() => setLeaving(a.id)}
                            >
                                Disconnect
                            </button>
                        ))}
                </div>
            ))}
            {delivery.available && (
                <form
                    method="post"
                    action="/v1/accounts/youtube/connect"
                    onSubmit={(e) => {
                        e.preventDefault()
                        router.post(
                            e.currentTarget.action,
                            {
                                brand_id: brand.id,
                                expected_channel: expected || null,
                            },
                            options,
                        )
                    }}
                >
                    <label>
                        Intended channel ID (optional)
                        <input
                            name="expected_channel"
                            value={expected}
                            pattern="UC[A-Za-z0-9_\-]{22}"
                            autoCorrect="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            aria-describedby="expected-help"
                            onChange={(e) => setExpected(e.target.value.trim())}
                        />
                    </label>
                    <small id="expected-help">
                        If Google returns a different channel, nothing is
                        connected.
                    </small>
                    <button
                        className="primary"
                        type="submit"
                        disabled={busy || outboundPaused}
                    >
                        {outboundPaused
                            ? 'Outbound actions are paused'
                            : delivery.accounts.length
                              ? 'Connect another channel'
                              : 'Connect YouTube'}
                    </button>
                </form>
            )}
        </section>
    )
}

const when = (iso: string) =>
    new Date(
        iso.replace(' ', 'T') + (iso.includes('T') ? '' : 'Z'),
    ).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    })

/** Starts the harmless worker check. Its result shares this request's trace. */
function WorkerCheck() {
    const { brand, checks, outboundPaused, busy, setBusy } = useStudio()
    return (
        <section className="panel list">
            <h2 id="worker">Worker check</h2>
            <small>
                Runs a local checksum through the queue. It uses no provider,
                credentials or network. Outbound actions are{' '}
                <strong>{outboundPaused ? 'paused' : 'enabled'}</strong> for
                this server.
            </small>
            <button
                className="primary"
                disabled={busy}
                onClick={() =>
                    router.post(
                        '/checks',
                        { brand_id: brand.id, key: crypto.randomUUID() },
                        {
                            preserveScroll: true,
                            onStart: () => setBusy(true),
                            onFinish: () => setBusy(false),
                        },
                    )
                }
            >
                Run worker check
            </button>
            {checks.length === 0 ? (
                <small>No checks yet.</small>
            ) : (
                <ul className="checks" aria-label="Recent worker checks">
                    {checks.map((c) => (
                        <li className="row" key={c.id}>
                            <span>{when(c.created_at)}</span>
                            <b data-state={c.state}>{c.state}</b>
                            <small title="Trace ID">
                                trace {c.trace_id.slice(0, 8)}
                            </small>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}

/** Owner stop controls. Each change is audited. Pausing stops new work; it does not retract accepted effects. */
function OwnerControls() {
    const { controls, busy, setBusy } = useStudio()
    const set = (data: Record<string, boolean>) =>
        router.patch('/v1/controls', data, {
            preserveScroll: true,
            onStart: () => setBusy(true),
            onFinish: () => setBusy(false),
        })
    return (
        <section className="panel list" aria-labelledby="stop">
            <h2 id="stop">Stop controls</h2>
            <small>
                Freezing spending holds paid work. Pausing holds all new work.
            </small>
            <div className="controls" role="group" aria-label="Owner controls">
                <button
                    aria-pressed={controls.spending_frozen}
                    disabled={busy}
                    onClick={() =>
                        set({ spending_frozen: !controls.spending_frozen })
                    }
                >
                    {controls.spending_frozen ? (
                        <Play size={15} />
                    ) : (
                        <Snowflake size={15} />
                    )}
                    {controls.spending_frozen
                        ? 'Unfreeze spending'
                        : 'Freeze spending'}
                </button>
                <button
                    aria-pressed={controls.work_paused}
                    disabled={busy}
                    onClick={() => set({ work_paused: !controls.work_paused })}
                >
                    {controls.work_paused ? (
                        <Play size={15} />
                    ) : (
                        <Pause size={15} />
                    )}
                    {controls.work_paused ? 'Resume work' : 'Pause all work'}
                </button>
            </div>
        </section>
    )
}

/** Paid generation switch and the owner's monthly ceiling. Settled, reserved and remaining stay separate. */
function Spending() {
    const { controls, budget, busy, setBusy } = useStudio()
    const form = useForm({
        cap: budget ? ringgit(budget.cap_minor).slice(3) : '',
    })
    return (
        <section className="panel list" aria-labelledby="spending-title">
            <h2 id="spending-title">Spending</h2>
            <small>
                Paid generation is off until you allow it. Every paid attempt
                still needs your approval in the run panel. Only the simulated
                fixture provider is installed.
            </small>
            <label className="row">
                Allow paid generation
                <input
                    type="checkbox"
                    role="switch"
                    {...{ switch: '' }}
                    checked={controls.paid_enabled}
                    disabled={busy}
                    onChange={(e) =>
                        router.patch(
                            '/v1/controls',
                            { paid_enabled: e.target.checked },
                            {
                                preserveScroll: true,
                                onStart: () => setBusy(true),
                                onFinish: () => setBusy(false),
                            },
                        )
                    }
                />
            </label>
            <form
                onSubmit={(e) => {
                    e.preventDefault()
                    form.put('/v1/budget', { preserveScroll: true })
                }}
            >
                <label>
                    Monthly ceiling in ringgit
                    <input
                        name="cap"
                        inputMode="decimal"
                        placeholder="5.00"
                        required
                        pattern="\d{1,9}(\.\d{1,2})?"
                        value={form.data.cap}
                        onChange={(e) => form.setData('cap', e.target.value)}
                    />
                </label>
                {form.errors.cap && <p role="alert">{form.errors.cap}</p>}
                <button className="primary" disabled={form.processing}>
                    Save ceiling
                </button>
            </form>
            {budget ? (
                <dl className="facts" aria-label="This month">
                    <div>
                        <dt>Ceiling</dt>
                        <dd>{ringgit(budget.cap_minor)}</dd>
                    </div>
                    <div>
                        <dt>Settled</dt>
                        <dd>{ringgit(budget.settled_minor)}</dd>
                    </div>
                    <div>
                        <dt>Reserved</dt>
                        <dd>{ringgit(budget.reserved_minor)}</dd>
                    </div>
                    <div>
                        <dt>Remaining</dt>
                        <dd>{ringgit(budget.remaining_minor)}</dd>
                    </div>
                </dl>
            ) : (
                <small>
                    No ceiling this month. Paid work waits until you set one.
                </small>
            )}
        </section>
    )
}

export function Settings() {
    const { brand, demo, setDemo } = useStudio()
    return (
        <div className="preferences">
            <div
                className="section-links"
                role="group"
                aria-label="Settings sections"
            >
                <a href="#workspace">Workspace</a>
                <a href="#display">Demo data</a>
                <a href="#spending-title">Spending</a>
                <a href="#stop">Stop controls</a>
                <a href="#worker">Worker check</a>
            </div>
            <section className="panel list">
                <h2 id="workspace">Workspace settings</h2>
                <small>
                    Set the name, language and scheduling time zone for{' '}
                    {brand.name}.
                </small>
                <BrandSettings brand={brand} />
            </section>
            <section className="panel list">
                <label className="row" id="display">
                    Show demo data
                    <input
                        type="checkbox"
                        checked={demo}
                        onChange={(e) => setDemo(e.target.checked)}
                    />
                </label>
                <small>
                    Example metrics, published videos and scheduled posts are
                    fictional and labelled as examples. They cannot be edited,
                    generated, scheduled or published. Hiding them leaves your
                    drafts untouched.
                </small>
            </section>
            <Spending />
            <OwnerControls />
            <WorkerCheck />
            <SignOut />
        </div>
    )
}
