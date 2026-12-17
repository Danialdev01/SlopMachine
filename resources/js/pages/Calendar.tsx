import { TopicQueue } from '../components/topics/TopicQueue'
import { router, usePage } from '@inertiajs/react'
import { Fragment, useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronDown, Download } from 'lucide-react'
import { useStudio } from '../context'
import { planApi } from '../planApi'
import {
    NotificationFields,
    ScheduleForm,
} from '../components/schedules/ScheduleForm'
import { ScheduleActivity, type Notice } from '../components/schedules/ScheduleActivity'
import '../../css/calendar.css'

type Target = { id: string; label: string; platform: string }
type Row = { id: string; version: number; state: string }
type Delivery = {
    id: string
    platform: string
    channel: string
    state: string
    simulated: boolean
    publication: string | null
    reason: string | null
    digest: string | null
}
type Slot = Row & {
    late: boolean
    schedule_id: string
    topic: string | null
    publish_at: string
    due_at: string
    reason: string | null
    notice: string | null
    snapshot: {
        timezone: string
        revision_id: string
        schedule_version: number
        mode: string
        planner?: { kind: string }
        targets?: unknown[]
    }
    episode: {
        state: string
        master: boolean
        qa: boolean
        honesty: {
            facts: { text: string; source: string }[]
            unsourced: string[]
            invented: string[]
            storytelling: string[]
        } | null
        checks: { scene: number; message: string }[]
    } | null
    deliveries: Delivery[]
}
export type CalendarData = {
    accounts: Target[]
    profiles: Target[]
    revisions: { id: string; name: string }[]
    activity: Notice[]
    emailEnabled: boolean
    schedules: (Row & {
        name: string
        mode: string
        timezone: string
        pause_reason: string | null
        generate_at: string
        publish_slots: string[]
        weekly_count: number | null
        notifications: { in_app: boolean; email: string | null }
    })[]
    slots: Slot[]
}
type Preview = {
    local: string
    local_date: string
    publish_at: string | null
    notice: string | null
}

// Text labels carry each state, so colour is never the only cue.
const GENERATION: Record<string, string> = {
    pending: 'Waiting to generate',
    claimed: 'Starting',
    held: 'Held',
    reserved: 'Queued for generation',
    draft: 'Draft ready for review',
    ready: 'Master ready',
    skipped: 'Skipped',
    cancelled: 'Cancelled',
    rescheduled: 'Moved',
}
const DELIVERY: Record<string, string> = {
    draft: 'Draft only, no release',
    awaiting_review: 'Needs your review',
    export_ready: 'Export package pending review',
    queued: 'Queued for automatic release',
    approved: 'Approved',
    exported: 'Package downloaded',
    simulated: 'Sent privately (simulated)',
    blocked: 'Blocked',
    missed: 'Missed, not backfilled',
    cancelled: 'Cancelled',
}
const PLATFORMS: Record<string, string> = {
    youtube: 'YouTube',
    tiktok: 'TikTok',
    instagram: 'Instagram',
    facebook: 'Facebook',
}
const MODES: Record<string, string> = {
    draft: 'Draft only',
    review: 'Review before publishing',
    automatic: 'Automatic where authorized',
}
const label = (map: Record<string, string>, state: string) =>
    map[state] ?? state.replaceAll('_', ' ')
const utc = (iso: string) => iso.slice(0, 16).replace('T', ' ') + ' UTC'

export function Calendar() {
    const data = usePage<{ calendar: CalendarData }>().props.calendar
    const { brand } = useStudio()
    const [schedule, setSchedule] = useState('')
    const [state, setState] = useState('')
    const [when, setWhen] = useState('upcoming')
    const [error, setError] = useState('')
    const [status, setStatus] = useState('')
    const [busy, setBusy] = useState(false)
    // Controls stay enabled while saving (a disabled control drops keyboard focus),
    // so a ref guards against a second request instead.
    const working = useRef(false)
    const statusLine = useRef<HTMLParagraphElement>(null)
    // A moved or skipped slot takes its buttons with it; once the new list has
    // rendered, keep keyboard focus on the announcement instead of the body.
    useEffect(() => {
        if (status && document.activeElement === document.body)
            statusLine.current?.focus()
    }, [data, status])
    const [preview, setPreview] = useState<Record<string, Preview[]>>({})
    // The announcement is a toast; dismiss it unless keyboard focus rests on it.
    useEffect(() => {
        if (!status) return
        const timer = setTimeout(() => {
            if (document.activeElement !== statusLine.current) setStatus('')
        }, 6000)
        return () => clearTimeout(timer)
    }, [status])
    // Jump from an activity entry to its release once the filters show it.
    const [target, setTarget] = useState('')
    useEffect(() => {
        if (!target) return
        document.getElementById('slot-' + target)?.focus()
        setTarget('')
    }, [target])
    const now = Date.now()
    const slots = data.slots.filter(
        (o) =>
            (!schedule || schedule === o.schedule_id) &&
            (when === 'all' ||
                (when === 'upcoming') === Date.parse(o.publish_at) > now) &&
            (!state ||
                state === o.state ||
                o.deliveries.some((d) => (d.publication || d.state) === state)),
    )
    async function run(
        path: string,
        body?: Record<string, unknown>,
        method = 'POST',
        done = '',
    ) {
        if (working.current) return
        working.current = true
        setBusy(true)
        setError('')
        setStatus('')
        try {
            if (!body) {
                const result = await planApi<{ slots: Preview[] }>(
                    '/v1/schedules/' + path + '/preview?brand_id=' + brand.id,
                )
                setPreview((p) => ({ ...p, [path]: result.slots }))
                return
            }
            await planApi(path, { ...body, brand_id: brand.id }, method)
            router.reload({
                only: ['calendar'],
                onFinish: () => {
                    working.current = false
                    setBusy(false)
                    setStatus(done || 'Saved.')
                },
            })
        } catch (err) {
            setError((err as Error).message)
            working.current = false
            setBusy(false)
        } finally {
            if (!body) {
                working.current = false
                setBusy(false)
            }
        }
    }
    function change(
        row: Row,
        action: string,
        extra: Record<string, unknown> = {},
    ) {
        return run(
            '/v1/' +
                ('schedule_id' in row ? 'occurrences' : 'schedules') +
                '/' +
                row.id,
            { action, version: row.version, ...extra },
            'PATCH',
            {
                pause: 'Schedule paused.',
                resume: 'Schedule resumed.',
                skip: 'Release skipped.',
                cancel: 'Release cancelled.',
                reschedule: 'Release moved.',
                notify: 'Notification settings saved.',
            }[action],
        )
    }
    const statuses = [
        ...new Set(
            data.slots.flatMap((o) => [
                o.state,
                ...o.deliveries.map((d) => d.publication || d.state),
            ]),
        ),
    ]
    return (
        <div className="calendar-page">
            {error && (
                <p role="alert" ref={(node) => node?.scrollIntoView({ block: 'nearest' })}>
                    {error}
                </p>
            )}
            <p
                className="cal-status"
                role="status"
                aria-live="polite"
                tabIndex={-1}
                ref={statusLine}
            >
                {status}
            </p>
            <div className="cal-wrap" aria-busy={busy}>
                <details className="cal-panel">
                    <summary>
                        <CalendarDays size={19} aria-hidden="true" /> New
                        schedule <ChevronDown size={16} aria-hidden="true" />
                    </summary>
                    <ScheduleForm data={data} save={run} />
                </details>
                <section className="cal-panel" aria-labelledby="cal-schedules">
                    <h2 id="cal-schedules">Schedules</h2>
                    {!data.schedules.length && (
                        <p>
                            No schedules yet. Choose a template and set the
                            local times for each release.
                        </p>
                    )}
                    {data.schedules.map((s) => (
                        <div className="cal-item" key={s.id}>
                            <div className="cal-line">
                                <div>
                                    <strong>{s.name}</strong>
                                    <p>
                                        {s.timezone} · generate {s.generate_at}{' '}
                                        · publish {s.publish_slots.join(', ')}
                                        {s.weekly_count
                                            ? ` · at most ${s.weekly_count} a week`
                                            : ''}{' '}
                                        · {label(MODES, s.mode)}
                                    </p>
                                </div>
                                <span data-state={s.state}>
                                    {s.state === 'active' ? 'Active' : 'Paused'}
                                </span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        change(
                                            s,
                                            s.state === 'active'
                                                ? 'pause'
                                                : 'resume',
                                        )
                                    }
                                >
                                    {s.state === 'active' ? 'Pause' : 'Resume'}
                                </button>
                                <button
                                    type="button"
                                    aria-expanded={!!preview[s.id]}
                                    onClick={() =>
                                        preview[s.id]
                                            ? setPreview((p) =>
                                                  Object.fromEntries(
                                                      Object.entries(p).filter(
                                                          ([id]) => id !== s.id,
                                                      ),
                                                  ),
                                              )
                                            : run(s.id)
                                    }
                                >
                                    {preview[s.id]
                                        ? 'Hide times'
                                        : 'Preview week'}
                                </button>
                            </div>
                            {s.pause_reason && (
                                <p className="cal-reason">
                                    Paused: {s.pause_reason}
                                </p>
                            )}
                            <details>
                                <summary>
                                    Notifications:{' '}
                                    {[
                                        s.notifications.in_app && 'studio activity',
                                        s.notifications.email &&
                                            `email ${s.notifications.email}${data.emailEnabled ? '' : ' (sending off)'}`,
                                    ]
                                        .filter(Boolean)
                                        .join(', ') || 'off'}
                                </summary>
                                <form
                                    className="cal-form"
                                    key={s.version}
                                    aria-label={`Notifications for ${s.name}`}
                                    onSubmit={(e) => {
                                        e.preventDefault()
                                        const f = new FormData(e.currentTarget)
                                        change(s, 'notify', {
                                            notifications: {
                                                in_app: f.has('notify_in_app'),
                                                email: f.get('notify_email') || null,
                                            },
                                        })
                                    }}
                                >
                                    <NotificationFields
                                        value={s.notifications}
                                        emailEnabled={data.emailEnabled}
                                    />
                                    <button type="submit">
                                        Save notifications
                                    </button>
                                </form>
                            </details>
                            {preview[s.id] && (
                                <ul className="cal-times" aria-label={`Upcoming times for ${s.name}`}>
                                    {preview[s.id].map((p, i) => (
                                        <li key={i}>
                                            <span>
                                                {p.local_date} {p.local}{' '}
                                                {s.timezone}
                                            </span>
                                            <span>
                                                {p.publish_at
                                                    ? utc(p.publish_at)
                                                    : 'Skipped'}
                                            </span>
                                            {p.notice && <em>{p.notice}</em>}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    ))}
                </section>
                <ScheduleActivity
                    notices={data.activity}
                    onShow={(id) => {
                        setWhen('all')
                        setSchedule('')
                        setState('')
                        setTarget(id)
                    }}
                />
                <section className="cal-panel" aria-labelledby="cal-releases">
                    <div className="cal-line">
                        <h2 id="cal-releases">Release calendar</h2>
                        <search className="cal-line">
                            <select
                                aria-label="Filter by time"
                                value={when}
                                onChange={(e) => setWhen(e.target.value)}
                            >
                                <option value="upcoming">Upcoming</option>
                                <option value="past">History</option>
                                <option value="all">All times</option>
                            </select>
                            <select
                                aria-label="Filter by schedule"
                                value={schedule}
                                onChange={(e) => setSchedule(e.target.value)}
                            >
                                <option value="">All schedules</option>
                                {data.schedules.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.name}
                                    </option>
                                ))}
                            </select>
                            <select
                                aria-label="Filter by status"
                                value={state}
                                onChange={(e) => setState(e.target.value)}
                            >
                                <option value="">All statuses</option>
                                {statuses.map((s) => (
                                    <option key={s} value={s}>
                                        {GENERATION[s] ?? label(DELIVERY, s)}
                                    </option>
                                ))}
                            </select>
                        </search>
                    </div>
                    {!slots.length && (
                        <p>
                            {state || schedule || when !== 'upcoming'
                                ? 'No releases match these filters.'
                                : 'Release times appear here when the scheduler runs.'}
                        </p>
                    )}
                    {slots.map((o) => {
                        const s = data.schedules.find(
                            (x) => x.id === o.schedule_id,
                        )
                        const zone = o.snapshot.timezone || s?.timezone || 'UTC'
                        const format = (date: string) =>
                            new Date(date).toLocaleString('en-GB', {
                                timeZone: zone,
                                dateStyle: 'medium',
                                timeStyle: 'short',
                            })
                        const editable =
                            ['pending', 'held', 'reserved'].includes(o.state) &&
                            Date.parse(o.publish_at) > now
                        return (
                            <article
                                className="cal-item"
                                id={'slot-' + o.id}
                                tabIndex={-1}
                                key={o.id}
                                aria-label={`${o.topic || s?.name} at ${format(o.publish_at)}`}
                            >
                                <div className="cal-line">
                                    <strong>{o.topic || s?.name}</strong>
                                    <span data-state={o.state}>
                                        Generation:{' '}
                                        {label(GENERATION, o.state)}
                                    </span>
                                </div>
                                <p>
                                    Generate {format(o.due_at)} · Publish{' '}
                                    {format(o.publish_at)} ({zone}) ·{' '}
                                    {utc(o.publish_at)}
                                </p>
                                {(o.reason || o.notice) && (
                                    <p className="cal-reason">
                                        {o.reason} {o.notice}
                                    </p>
                                )}
                                {o.episode && (
                                    <p>
                                        Episode {label(GENERATION, o.episode.state)}
                                        {o.episode.master
                                            ? o.episode.qa
                                                ? ' · private master passed QA'
                                                : ' · master failed QA'
                                            : ' · script and storyboard only'}
                                    </p>
                                )}
                                {o.episode?.honesty && (
                                    <details className="cal-honesty">
                                        <summary>Facts and invented details</summary>
                                        <dl>
                                            {o.episode.honesty.facts.length > 0 && (
                                                <>
                                                    <dt>Checked facts</dt>
                                                    {o.episode.honesty.facts.map((f, i) => (
                                                        <dd key={i}>
                                                            {f.text}{' '}
                                                            <a href={f.source} target="_blank" rel="noreferrer">
                                                                Source
                                                            </a>
                                                        </dd>
                                                    ))}
                                                </>
                                            )}
                                            {(
                                                [
                                                    ['No source', o.episode.honesty.unsourced],
                                                    ['Invented', o.episode.honesty.invented],
                                                    ['Storytelling lines', o.episode.honesty.storytelling],
                                                    ['Suggestions', o.episode.checks.map((c) => `Scene ${c.scene}: ${c.message}`)],
                                                ] as [string, string[]][]
                                            )
                                                .filter(([, rows]) => rows.length > 0)
                                                .map(([name, rows]) => (
                                                    <Fragment key={name}>
                                                        <dt>{name}</dt>
                                                        {rows.map((row, i) => (
                                                            <dd key={i}>{row}</dd>
                                                        ))}
                                                    </Fragment>
                                                ))}
                                        </dl>
                                    </details>
                                )}
                                {o.deliveries.length > 0 && (
                                    <ul className="cal-deliveries" aria-label="Destinations">
                                        {o.deliveries.map((d) => (
                                            <li key={d.id}>
                                                <span className="cal-dest">
                                                    {label(PLATFORMS, d.platform)} ·{' '}
                                                    {d.channel === 'export'
                                                        ? 'Manual export'
                                                        : 'API'}
                                                </span>
                                                <span data-state={d.state}>
                                                    {d.publication
                                                        ? d.publication.replaceAll('_', ' ')
                                                        : label(DELIVERY, d.state)}
                                                </span>
                                                {d.reason && <em>{d.reason}</em>}
                                                {d.digest && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            run(
                                                                '/v1/deliveries/' + d.id,
                                                                { action: 'approve', digest: d.digest },
                                                                'POST',
                                                                'Release approved for ' + label(PLATFORMS, d.platform) + '.',
                                                            )
                                                        }
                                                    >
                                                        Approve {label(PLATFORMS, d.platform)}
                                                    </button>
                                                )}
                                                {d.channel === 'api' &&
                                                    d.state === 'approved' &&
                                                    (o.late ? (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                run(
                                                                    '/v1/deliveries/' + d.id,
                                                                    { action: 'simulate' },
                                                                    'POST',
                                                                    'Sent privately (simulated).',
                                                                )
                                                            }
                                                        >
                                                            Send now (simulated)
                                                        </button>
                                                    ) : (
                                                        <em>Sends at the publish time.</em>
                                                    ))}
                                                {d.channel === 'export' &&
                                                    ['approved', 'exported'].includes(d.state) && (
                                                        <a
                                                            className="cal-link"
                                                            href={'/v1/deliveries/' + d.id + '/package'}
                                                            download
                                                        >
                                                            <Download size={15} aria-hidden="true" />{' '}
                                                            Download package
                                                        </a>
                                                    )}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                                <details>
                                    <summary>
                                        {editable ? 'Change or view snapshot' : 'Snapshot'}
                                    </summary>
                                    <dl className="cal-snapshot">
                                        <dt>Schedule</dt>
                                        <dd>
                                            {s?.name} · version{' '}
                                            {o.snapshot.schedule_version}
                                        </dd>
                                        <dt>Mode</dt>
                                        <dd>{label(MODES, o.snapshot.mode)}</dd>
                                        <dt>Revision</dt>
                                        <dd>{o.snapshot.revision_id}</dd>
                                        <dt>Planner</dt>
                                        <dd>
                                            {o.snapshot.planner?.kind === 'local_script' ||
                                            !o.snapshot.planner
                                                ? 'Local script writer'
                                                : o.snapshot.planner.kind}
                                        </dd>
                                        <dt>Destinations</dt>
                                        <dd>{o.snapshot.targets?.length ?? 0}</dd>
                                    </dl>
                                    {editable && (
                                        <form
                                            className="cal-line"
                                            aria-label="Change this release"
                                            onSubmit={(e) => {
                                                e.preventDefault()
                                                change(o, 'reschedule', {
                                                    publish_local: new FormData(
                                                        e.currentTarget,
                                                    ).get('date'),
                                                })
                                            }}
                                        >
                                            <label>
                                                New release time ({zone})
                                                <input
                                                    type="datetime-local"
                                                    name="date"
                                                    required
                                                />
                                            </label>
                                            <button type="submit">Reschedule</button>
                                            <button
                                                type="button"
                                                onClick={() => change(o, 'skip')}
                                            >
                                                Skip
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => change(o, 'cancel')}
                                            >
                                                Cancel release
                                            </button>
                                        </form>
                                    )}
                                </details>
                            </article>
                        )
                    })}
                </section>
            </div>
            <TopicQueue brandId={brand.id} />
        </div>
    )
}
