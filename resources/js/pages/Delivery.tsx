import { router } from '@inertiajs/react'
import { useId, useState, type FormEvent } from 'react'
import { useStudio } from '../context'
import type { ProjectData } from './Project'

export type Account = {
    id: string
    title: string
    handle: string | null
    external_id: string
    state: string
}
export type Connection = {
    id: string
    account_id: string | null
    state: string
    channel_id: string
    channel_title: string
    channel_handle: string | null
    scopes: string[]
    refreshed_at: string | null
    revocation: string | null
    created_at: string
    account_state: string | null
}
export type Publication = {
    id: string
    project_id: string
    cut_id: string
    route: 'manual' | 'youtube'
    account_id: string | null
    intent_key: string
    master_digest: string
    metadata_revision: number
    title: string
    description: string
    audience: string
    privacy: string
    disclosure: string
    disclosure_notes: string
    window_start: string | null
    window_end: string | null
    state: string
    hold_reason: string | null
    approved_at: string | null
    approval_expires_at: string | null
    approval_valid: boolean
    handed_off_at: string | null
    external_id: string | null
    external_channel: string | null
    external_url: string | null
    processing: string | null
    actual_visibility: string | null
    published_at: string | null
    verification: string | null
    confirmed_at: string | null
    attempts: {
        ordinal: number
        state: string
        error_code: string | null
        evidence: string | null
        external_id: string | null
    }[]
    account: Pick<Account, 'title' | 'handle' | 'external_id' | 'state'> | null
}
export type DeliveryData = {
    publications: Publication[]
    connections: Connection[]
    accounts: Account[]
    available: boolean
    simulated: boolean
    api_enabled: boolean
    public_allowed: boolean
    checklist: string[]
}

const labels: Record<string, string> = {
    draft: 'Needs approval',
    approved: 'Approved',
    handed_off: 'Awaiting owner upload',
    submitting: 'Sending',
    unknown: 'Outcome unknown',
    processing: 'Processing',
    confirmed: 'Confirmed',
    restricted: 'Restricted',
    failed: 'Not accepted',
    held: 'On hold',
    cancelled: 'Cancelled',
    not_made_for_kids: 'Not made for kids',
    made_for_kids: 'Made for kids',
    synthetic: 'Altered or synthetic content',
    none: 'No disclosure needed',
    owner_reported: 'Owner reported',
    owner_checked_studio: 'Owner checked YouTube Studio',
    api_status: 'YouTube API status',
}
const label = (key: string | null) => (key ? (labels[key] ?? key) : '—')
const when = (iso: string | null) =>
    iso
        ? new Date(
              iso.replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? '' : 'Z'),
          ).toLocaleString('en-GB', {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
          })
        : '—'

type Send = (
    method: 'post' | 'patch',
    url: string,
    data: Record<string, unknown>,
) => void

function Choice({
    name,
    legend,
    options,
    value,
    set,
    disabled = [],
}: {
    name: string
    legend: string
    options: string[]
    value: string
    set: (v: string) => void
    disabled?: string[]
}) {
    return (
        <fieldset className="choice">
            <legend>{legend}</legend>
            {options.map((o) => (
                <label key={o} className="hook-option">
                    <input
                        type="radio"
                        name={name}
                        value={o}
                        checked={value === o}
                        disabled={disabled.includes(o)}
                        onChange={() => set(o)}
                    />
                    {label(o)}
                </label>
            ))}
        </fieldset>
    )
}

type Fields = {
    title: string
    description: string
    audience: string
    privacy: string
    disclosure: string
    disclosure_notes: string
}

function Metadata({
    fields,
    set,
    publicAllowed,
}: {
    fields: Fields
    set: (f: Fields) => void
    publicAllowed: boolean
}) {
    const id = useId()
    return (
        <>
            <label>
                Title
                <input
                    name="title"
                    required
                    maxLength={100}
                    value={fields.title}
                    onChange={(e) => set({ ...fields, title: e.target.value })}
                />
            </label>
            <label>
                Description
                <textarea
                    name="description"
                    rows={3}
                    maxLength={5000}
                    value={fields.description}
                    onChange={(e) =>
                        set({ ...fields, description: e.target.value })
                    }
                />
            </label>
            <Choice
                name={id + 'audience'}
                legend="Audience"
                options={['not_made_for_kids', 'made_for_kids']}
                value={fields.audience}
                set={(audience) => set({ ...fields, audience })}
            />
            <Choice
                name={id + 'privacy'}
                legend="Visibility"
                options={['private', 'unlisted', 'public']}
                value={fields.privacy}
                set={(privacy) => set({ ...fields, privacy })}
                disabled={publicAllowed ? [] : ['unlisted', 'public']}
            />
            {!publicAllowed && (
                <p>
                    Private test only. A wider audience needs a separate owner
                    decision.
                </p>
            )}
            <Choice
                name={id + 'disclosure'}
                legend="Disclosure"
                options={['synthetic', 'none']}
                value={fields.disclosure}
                set={(disclosure) => set({ ...fields, disclosure })}
            />
            <label>
                Disclosure notes
                <input
                    name="disclosure_notes"
                    required
                    maxLength={500}
                    value={fields.disclosure_notes}
                    onChange={(e) =>
                        set({ ...fields, disclosure_notes: e.target.value })
                    }
                />
            </label>
        </>
    )
}

function Plan({
    project,
    delivery,
    send,
    busy,
}: {
    project: ProjectData
    delivery: DeliveryData
    send: Send
    busy: boolean
}) {
    const { brand } = useStudio()
    const [key] = useState(() => crypto.randomUUID())
    const connected = delivery.accounts.filter((a) => a.state === 'connected')
    const [route, setRoute] = useState('manual')
    const [account, setAccount] = useState(connected[0]?.id ?? '')
    const [fields, setFields] = useState<Fields>({
        title: project.premise.slice(0, 100),
        description: '',
        audience: 'not_made_for_kids',
        privacy: 'private',
        disclosure: 'synthetic',
        disclosure_notes: '',
    })
    const id = useId()
    return (
        <form
            aria-labelledby={id}
            method="post"
            action={'/v1/projects/' + project.id + '/publications'}
            onSubmit={(e) => {
                e.preventDefault()
                send('post', e.currentTarget.action, {
                    ...fields,
                    brand_id: brand.id,
                    cut_id: project.cuts[0].id,
                    route,
                    account_id: route === 'youtube' ? account : null,
                    request_key: key,
                })
            }}
        >
            <h4 id={id}>New release package</h4>
            <p>
                Cut {project.cuts[0].attempt} · master{' '}
                <code>{project.cuts[0].master?.sha256.slice(0, 12)}</code>. The
                master is never changed by a release.
            </p>
            <fieldset className="choice">
                <legend>Destination</legend>
                <label className="hook-option">
                    <input
                        type="radio"
                        name="route"
                        value="manual"
                        checked={route === 'manual'}
                        onChange={() => setRoute('manual')}
                    />
                    Manual hand-off to YouTube Studio
                </label>
                <label className="hook-option">
                    <input
                        type="radio"
                        name="route"
                        value="youtube"
                        checked={route === 'youtube'}
                        disabled={!connected.length}
                        onChange={() => setRoute('youtube')}
                    />
                    YouTube API
                    {delivery.simulated ? ' (simulated)' : ''}
                </label>
            </fieldset>
            {!connected.length && (
                <p>Connect a channel in Accounts to use the API route.</p>
            )}
            {route === 'youtube' && (
                <label>
                    Channel
                    <select
                        name="account_id"
                        value={account}
                        onChange={(e) => setAccount(e.target.value)}
                    >
                        {connected.map((a) => (
                            <option key={a.id} value={a.id}>
                                {a.title} · {a.external_id}
                            </option>
                        ))}
                    </select>
                </label>
            )}
            <Metadata
                fields={fields}
                set={setFields}
                publicAllowed={delivery.public_allowed}
            />
            <button className="primary" type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Create release package'}
            </button>
        </form>
    )
}

function Edit({
    p,
    send,
    busy,
    publicAllowed,
}: {
    p: Publication
    send: Send
    busy: boolean
    publicAllowed: boolean
}) {
    const { brand } = useStudio()
    const [fields, setFields] = useState<Fields>({
        title: p.title,
        description: p.description,
        audience: p.audience,
        privacy: p.privacy,
        disclosure: p.disclosure,
        disclosure_notes: p.disclosure_notes,
    })
    return (
        <details>
            <summary>Edit details</summary>
            <form
                method="post"
                action={'/v1/publications/' + p.id}
                onSubmit={(e) => {
                    e.preventDefault()
                    send('patch', e.currentTarget.action, {
                        ...fields,
                        brand_id: brand.id,
                        metadata_revision: p.metadata_revision,
                        window_start: p.window_start,
                        window_end: p.window_end,
                    })
                }}
            >
                <Metadata
                    fields={fields}
                    set={setFields}
                    publicAllowed={publicAllowed}
                />
                <p>Saving withdraws any approval for this release.</p>
                <button className="primary" type="submit" disabled={busy}>
                    Save revision {p.metadata_revision + 1}
                </button>
            </form>
        </details>
    )
}

function Record({
    p,
    checklist,
    send,
    busy,
}: {
    p: Publication
    checklist: string[]
    send: Send
    busy: boolean
}) {
    const { brand } = useStudio()
    const id = useId()
    const [checked, setChecked] = useState<string[]>([])
    const [visibility, setVisibility] = useState(p.privacy)
    const [verification, setVerification] = useState('owner_checked_studio')
    function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        const time = String(form.get('published_at') ?? '')
        send('post', e.currentTarget.action, {
            brand_id: brand.id,
            url: form.get('url'),
            channel_id: form.get('channel_id'),
            video_id: form.get('video_id'),
            visibility,
            verification,
            published_at: time ? new Date(time).toISOString() : '',
            checklist: checked,
        })
    }
    const off = {
        autoCorrect: 'off',
        autoCapitalize: 'none',
        spellCheck: false,
    } as const
    return (
        <form
            aria-labelledby={id}
            method="post"
            action={'/v1/publications/' + p.id + '/confirm'}
            onSubmit={submit}
        >
            <h4 id={id}>Record the published video</h4>
            <fieldset className="choice">
                <legend>Owner checklist</legend>
                {checklist.map((c) => (
                    <label key={c} className="cut-check">
                        <input
                            type="checkbox"
                            name="checklist"
                            value={c}
                            checked={checked.includes(c)}
                            onChange={(e) =>
                                setChecked(
                                    e.target.checked
                                        ? [...checked, c]
                                        : checked.filter((x) => x !== c),
                                )
                            }
                        />
                        {c}
                    </label>
                ))}
            </fieldset>
            <label>
                Video URL
                <input
                    name="url"
                    type="url"
                    required
                    inputMode="url"
                    placeholder="https://youtube.com/shorts/…"
                    {...off}
                />
            </label>
            <div className="release-pair">
                <label>
                    Channel ID
                    <input
                        name="channel_id"
                        required
                        pattern="UC[A-Za-z0-9_\-]{22}"
                        {...off}
                    />
                </label>
                <label>
                    Video ID
                    <input
                        name="video_id"
                        required
                        pattern="[A-Za-z0-9_\-]{11}"
                        {...off}
                    />
                </label>
            </div>
            <label>
                Published at (your time)
                <input name="published_at" type="datetime-local" required />
            </label>
            <Choice
                name={id + 'visibility'}
                legend="Actual visibility"
                options={['private', 'unlisted', 'public']}
                value={visibility}
                set={setVisibility}
            />
            <Choice
                name={id + 'verification'}
                legend="How you verified it"
                options={['owner_checked_studio', 'owner_reported']}
                value={verification}
                set={setVerification}
            />
            <button className="primary" type="submit" disabled={busy}>
                Record upload
            </button>
        </form>
    )
}

function Release({
    p,
    delivery,
    send,
    busy,
}: {
    p: Publication
    delivery: DeliveryData
    send: Send
    busy: boolean
}) {
    const { brand, outboundPaused } = useStudio()
    const [rights, setRights] = useState(false)
    const base = '/v1/publications/' + p.id
    const post = (path: string, data: Record<string, unknown> = {}) =>
        send('post', base + path, { brand_id: brand.id, ...data })
    const open = ['draft', 'approved', 'failed', 'held', 'handed_off']
    return (
        <article className="release" data-state={p.state}>
            <div className="spread">
                <h4>
                    {p.route === 'manual'
                        ? 'Manual hand-off'
                        : 'YouTube API' + (delivery.simulated ? ' (simulated)' : '')}
                </h4>
                <span className="release-state">{label(p.state)}</span>
            </div>
            <dl>
                <div>
                    <dt>Title</dt>
                    <dd>{p.title}</dd>
                </div>
                <div>
                    <dt>Revision</dt>
                    <dd>{p.metadata_revision}</dd>
                </div>
                <div>
                    <dt>Audience</dt>
                    <dd>{label(p.audience)}</dd>
                </div>
                <div>
                    <dt>Requested</dt>
                    <dd>{p.privacy}</dd>
                </div>
                <div>
                    <dt>Disclosure</dt>
                    <dd>{label(p.disclosure)}</dd>
                </div>
                <div>
                    <dt>Master</dt>
                    <dd>
                        <code>{p.master_digest.slice(0, 12)}</code>
                    </dd>
                </div>
                {p.account && (
                    <div>
                        <dt>Channel</dt>
                        <dd>
                            {p.account.title} · {p.account.external_id}
                        </dd>
                    </div>
                )}
                {p.state === 'approved' && (
                    <div>
                        <dt>Approval expires</dt>
                        <dd>{when(p.approval_expires_at)}</dd>
                    </div>
                )}
            </dl>
            {p.hold_reason && <p className="release-note">{p.hold_reason}</p>}
            {p.external_id && (
                <dl className="release-outcome">
                    <div>
                        <dt>Video ID</dt>
                        <dd>
                            {p.external_url ? (
                                <a
                                    href={p.external_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    {p.external_id}
                                </a>
                            ) : (
                                p.external_id
                            )}
                        </dd>
                    </div>
                    <div>
                        <dt>Actual visibility</dt>
                        <dd>{p.actual_visibility ?? 'Not yet known'}</dd>
                    </div>
                    <div>
                        <dt>Published</dt>
                        <dd>{when(p.published_at)}</dd>
                    </div>
                    <div>
                        <dt>Verified by</dt>
                        <dd>{label(p.verification)}</dd>
                    </div>
                </dl>
            )}
            {p.attempts.length > 0 && (
                <details>
                    <summary>Attempts ({p.attempts.length})</summary>
                    <ol>
                        {p.attempts.map((a) => (
                            <li key={a.ordinal}>
                                {a.state}
                                {a.error_code ? ' · ' + a.error_code : ''}
                                {a.evidence ? ' · ' + a.evidence : ''}
                            </li>
                        ))}
                    </ol>
                </details>
            )}
            {['draft', 'failed'].includes(p.state) && !p.approval_valid && (
                <>
                    <label className="cut-check">
                        <input
                            type="checkbox"
                            checked={rights}
                            onChange={(e) => setRights(e.target.checked)}
                        />
                        Rights, audience, disclosure and this exact master are
                        checked
                    </label>
                    <button
                        className="primary"
                        type="button"
                        disabled={busy || !rights}
                        onClick={() =>
                            post('/approve', {
                                metadata_revision: p.metadata_revision,
                                master_digest: p.master_digest,
                                rights: true,
                            })
                        }
                    >
                        Approve release
                    </button>
                </>
            )}
            {p.route === 'manual' &&
                ['approved', 'handed_off'].includes(p.state) && (
                    <a
                        className="primary"
                        href={base + '/package'}
                        download
                        onClick={() =>
                            setTimeout(
                                () => router.reload({ only: ['delivery'] }),
                                900,
                            )
                        }
                    >
                        Download hand-off package
                    </a>
                )}
            {p.route === 'manual' && p.state === 'handed_off' && (
                <Record
                    p={p}
                    checklist={delivery.checklist}
                    send={send}
                    busy={busy}
                />
            )}
            {p.route === 'youtube' &&
                (p.state === 'approved' ||
                    (p.state === 'failed' && p.approval_valid)) && (
                    <>
                        {!delivery.api_enabled && (
                            <p>API uploads are off on this server.</p>
                        )}
                        {outboundPaused && <p>Outbound actions are paused.</p>}
                        <button
                            className="primary"
                            type="button"
                            disabled={
                                busy || !delivery.api_enabled || outboundPaused
                            }
                            onClick={() => post('/submit')}
                        >
                            {p.state === 'failed'
                                ? 'Retry upload'
                                : 'Send ' + p.privacy + ' upload'}
                        </button>
                    </>
                )}
            {p.route === 'youtube' &&
                ['unknown', 'processing', 'submitting'].includes(p.state) && (
                    <button
                        className="primary"
                        type="button"
                        disabled={busy}
                        onClick={() => post('/reconcile')}
                    >
                        Check with YouTube
                    </button>
                )}
            {['draft', 'approved', 'failed', 'held'].includes(p.state) && (
                <Edit
                    key={p.metadata_revision}
                    p={p}
                    send={send}
                    busy={busy}
                    publicAllowed={delivery.public_allowed}
                />
            )}
            {open.includes(p.state) && (
                <button
                    className="link"
                    type="button"
                    disabled={busy}
                    onClick={() => post('/cancel')}
                >
                    Cancel this release
                </button>
            )}
        </article>
    )
}

export function Delivery({
    project,
    delivery,
}: {
    project: ProjectData
    delivery: DeliveryData
}) {
    const [busy, setBusy] = useState(false)
    const send: Send = (method, url, data) => {
        setBusy(true)
        router[method](url, data as never, {
            preserveScroll: true,
            onFinish: () => setBusy(false),
        })
    }
    const current = project.cuts[0]
    return (
        <div className="delivery">
            <p>
                Each release is one destination with its own approval and
                attempts. Approval covers this exact master, the metadata
                revision, channel, audience, visibility and disclosure. Any
                edit withdraws it.
            </p>
            {delivery.publications
                .filter((p) => p.state !== 'cancelled')
                .map((p) => (
                    <Release
                        key={p.id + p.state + p.metadata_revision}
                        p={p}
                        delivery={delivery}
                        send={send}
                        busy={busy}
                    />
                ))}
            {current?.reviewed && current.state === 'ready' && (
                <Plan
                    key={delivery.publications.length}
                    project={project}
                    delivery={delivery}
                    send={send}
                    busy={busy}
                />
            )}
        </div>
    )
}
