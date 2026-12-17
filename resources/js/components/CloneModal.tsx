import { Bookmark, RotateCcw, UploadCloud, X } from 'lucide-react'
import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type ClipboardEvent,
    type FormEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { planApi } from '../planApi'
import {
    CloneEvidenceViewer,
    type Evidence,
} from './templates/CloneEvidenceViewer'
import '../../css/clone.css'

export interface PlannerState {
    code: string
    label: string
    remedy: string
    reset_at: string | null
    checked_at: string | null
    runnable: boolean
    capabilities: { text?: boolean; vision?: boolean }
}
export interface CloneProfile {
    id: string
    platform: string
    label: string
    status: string
    state?: PlannerState
}
export interface CloneJob {
    id: string
    status_url: string
    title: string
    kind: string
    state: string
    stage: string
    attempt: number
    error_code?: string | null
    error?: string | null
    notices: string[]
    actions: string[]
    result?: string | null
    evidence?: Evidence | null
    external: boolean
    resets_at?: string | null
    repairs?: number
    language?: string
}
interface Rejection {
    code?: string
    offers?: string[]
    reference?: { platform: string; kind: string; canonical: string | null }
}

export const stages: [string, string][] = [
    ['retrieve', 'Retrieve'],
    ['extract', 'Extract frames and audio'],
    ['transcribe', 'Transcribe'],
    ['analyze', 'Analyze'],
    ['patterns', 'Identify patterns'],
    ['build', 'Build template'],
    ['ready', 'Ready for refinement'],
]
const MAX_BYTES = 20 * 1024 * 1024
const MAX_SECONDS = 60
const MAX_PIXELS = 1080 * 1920
const uses = ['footage', 'likeness', 'voice', 'music', 'publication']

/** Client hint only. The server's adapters decide what is supported. */
export function detect(value: string) {
    if (!value.trim()) return ''
    try {
        const u = new URL(value.trim())
        if (u.protocol !== 'https:') return 'HTTPS required'
        const host = u.hostname.replace(/^(www|m)\./, '')
        if (['youtube.com', 'youtu.be'].includes(host))
            return u.pathname.startsWith('/shorts/')
                ? 'YouTube Shorts'
                : 'YouTube'
        if (/^(vm\.|vt\.)?tiktok\.com$/.test(host)) return 'TikTok'
        if (host === 'instagram.com') return 'Instagram Reels'
        if (['facebook.com', 'fb.watch'].includes(host)) return 'Facebook Reels'
        return 'Direct HTTPS video'
    } catch {
        return 'Not a valid link'
    }
}

export const isActive = (j: CloneJob) => ['queued', 'running'].includes(j.state)
export function describe(j: CloneJob) {
    const stage = stages.find(([id]) => id === j.stage)?.[1] ?? j.stage
    switch (j.state) {
        case 'queued':
            return 'Queued · ' + stage
        case 'running':
            return stage
        case 'needs_input':
            return 'Analysis input needed'
        case 'succeeded':
            return 'Ready for refinement'
        case 'failed':
            return 'Stopped at ' + stage
        case 'expired':
            return 'Permission expired'
        default:
            return 'Cancelled'
    }
}

/**
 * Server-owned clone activity. Polls with backoff only while work is active
 * and refreshes after a reconnect or when the tab becomes visible again.
 */
export function useCloneJobs(brand: string) {
    const [jobs, setJobs] = useState<CloneJob[]>([])
    const [profiles, setProfiles] = useState<CloneProfile[]>([])
    const [tick, setTick] = useState(0)
    const refresh = useCallback(() => setTick((t) => t + 1), [])
    useEffect(() => {
        let disposed = false
        let timer = 0
        let delay = 2000
        async function load() {
            try {
                const list = await planApi<{
                    jobs: CloneJob[]
                    profiles: CloneProfile[]
                }>('/v1/clone?brand_id=' + brand)
                if (disposed) return
                setJobs(list.jobs)
                setProfiles(list.profiles)
                if (!list.jobs.some(isActive)) return
            } catch {
                // Keep the last known state and retry with backoff.
            }
            if (disposed) return
            timer = window.setTimeout(load, delay)
            delay = Math.min(delay * 1.6, 15000)
        }
        void load()
        const wake = () => document.visibilityState === 'visible' && refresh()
        window.addEventListener('online', refresh)
        document.addEventListener('visibilitychange', wake)
        return () => {
            disposed = true
            window.clearTimeout(timer)
            window.removeEventListener('online', refresh)
            document.removeEventListener('visibilitychange', wake)
        }
    }, [brand, tick, refresh])
    const upsert = useCallback(
        (job: CloneJob) => {
            setJobs((old) => [job, ...old.filter((j) => j.id !== job.id)])
            refresh()
        },
        [refresh],
    )
    return { jobs, profiles, refresh, upsert }
}

export async function cloneAction(brand: string, job: CloneJob, action: string) {
    return planApi<CloneJob>(job.status_url + '/' + action, {
        brand_id: brand,
    })
}

/** Persistent activity row: survives closing the modal and page changes. */
export function CloneActivity({
    brand,
    job,
    reopen,
    update,
}: {
    brand: string
    job: CloneJob
    reopen: () => void
    update: (job: CloneJob) => void
}) {
    const [busy, setBusy] = useState(false)
    const [failure, setFailure] = useState('')
    async function act(action: string) {
        if (busy) return
        setBusy(true)
        setFailure('')
        try {
            update(await cloneAction(brand, job, action))
        } catch (e) {
            setFailure((e as Error).message)
        } finally {
            setBusy(false)
        }
    }
    return (
        <div className="clone-activity" role="group" aria-label="Clone activity">
            <span className="clone-activity-text" aria-live="polite">
                <b>Clone</b> {job.title} · {describe(job)}
                {failure && ' · ' + failure}
            </span>
            <span className="clone-activity-actions">
                <button type="button" onClick={reopen}>
                    Open
                </button>
                {job.actions.includes('retry') && (
                    <button type="button" disabled={busy} onClick={() => act('retry')}>
                        Retry
                    </button>
                )}
                {job.actions.includes('cancel') && (
                    <button type="button" disabled={busy} onClick={() => act('cancel')}>
                        Cancel
                    </button>
                )}
                {job.result && <a href={job.result}>Open result</a>}
            </span>
        </div>
    )
}

function Stages({ job }: { job: CloneJob }) {
    const current = stages.findIndex(([id]) => id === job.stage)
    const finished = job.state === 'succeeded'
    return (
        <ol className="clone-stages">
            {stages.map(([id, name], i) => {
                const state =
                    finished || i < current
                        ? 'done'
                        : i === current
                          ? job.state === 'failed' || job.state === 'expired'
                              ? 'stopped'
                              : job.state === 'cancelled'
                                ? 'cancelled'
                                : 'current'
                          : 'waiting'
                return (
                    <li
                        key={id}
                        data-state={state}
                        aria-current={state === 'current' ? 'step' : undefined}
                    >
                        {name}
                        <span className="sr-only">
                            {' '}
                            ·{' '}
                            {
                                {
                                    done: 'done',
                                    current: 'in progress',
                                    stopped: 'stopped',
                                    cancelled: 'cancelled',
                                    waiting: 'waiting',
                                }[state]
                            }
                        </span>
                    </li>
                )
            })}
        </ol>
    )
}

const notices: Record<string, string> = {
    no_audio:
        'No audio stream. Voice, music and transcript stay marked as unknown.',
    silent_audio: 'The audio track is silent. A silent motion piece needs no output language.',
    transcript_unavailable:
        'No permitted local speech engine is configured. Import timestamped text to add a transcript.',
    output_language_required:
        'Choose the output language below before the template is built.',
}
/** Selectable only when it can run now (or is an owner-run import). Paid API keys never are. */
const selectable = (p: CloneProfile) =>
    p.platform === 'claude-code' || (p.state?.runnable ?? false)
const when = (iso: string) =>
    new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/**
 * Labelled native modal. The browser provides focus containment, Escape and
 * focus return to the control that opened it. Closing leaves work running.
 */
export function CloneModal({
    brand,
    jobId,
    jobs,
    profiles,
    close,
    update,
    show,
}: {
    brand: string
    jobId?: string
    jobs: CloneJob[]
    profiles: CloneProfile[]
    close: () => void
    update: (job: CloneJob) => void
    show: (jobId?: string) => void
}) {
    const dialog = useRef<HTMLDialogElement>(null)
    const fileInput = useRef<HTMLInputElement>(null)
    const urlInput = useRef<HTMLInputElement>(null)
    const sending = useRef(false)
    const key = useRef('')
    const [upload, setUpload] = useState(false)
    const [url, setUrl] = useState('')
    const [clip, setClip] = useState<File>()
    const [preview, setPreview] = useState('')
    const [meta, setMeta] = useState<{ seconds: number; width: number; height: number }>()
    const [dragging, setDragging] = useState(false)
    const [mode, setMode] = useState('formula')
    const [basis, setBasis] = useState('owner')
    const [allowed, setAllowed] = useState<string[]>([])
    const [profile, setProfile] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [rejection, setRejection] = useState<Rejection>()
    const [saved, setSaved] = useState('')
    const [detail, setDetail] = useState<CloneJob>()
    const listed = jobs.find((j) => j.id === jobId)
    const job = detail && detail.id === jobId ? { ...detail, ...listed, evidence: detail.evidence } : listed
    const selected = profiles.find((p) => p.id === profile)
    const query = '?brand_id=' + brand

    // Mounted only while open. close() lets the browser return focus to the opener before unmounting.
    useEffect(() => {
        const d = dialog.current
        if (d && !d.open) d.showModal()
    }, [])
    const dismiss = () => dialog.current?.close()
    // Bring a new error, and the alternatives it offers, into view without moving focus.
    useEffect(() => {
        if (error)
            dialog.current
                ?.querySelector('.clone-error')
                ?.scrollIntoView({ block: 'nearest' })
    }, [error])
    useEffect(() => {
        if (!jobId) (upload ? fileInput : urlInput).current?.focus()
    }, [upload, jobId])
    // Private evidence is only read for the job on screen.
    useEffect(() => {
        if (!jobId) return
        let disposed = false
        planApi<CloneJob>('/v1/clone/' + jobId + query)
            .then((d) => !disposed && setDetail(d))
            .catch(() => undefined)
        return () => {
            disposed = true
        }
    }, [jobId, listed?.state, listed?.attempt, query])
    useEffect(() => {
        if (!clip) return
        const src = URL.createObjectURL(clip)
        setPreview(src)
        setMeta(undefined)
        return () => URL.revokeObjectURL(src)
    }, [clip])

    function choose(file?: File) {
        if (!file) return
        key.current = ''
        setUpload(true)
        setClip(file)
        setRejection(undefined)
        setError(
            !/\.mp4$/i.test(file.name)
                ? 'Choose an MP4 file.'
                : file.size > MAX_BYTES
                  ? 'Maximum file size is 20 MiB.'
                  : '',
        )
    }
    function pasted(e: ClipboardEvent) {
        const file = e.clipboardData.files[0]
        if (file) {
            e.preventDefault()
            choose(file)
        }
    }
    function problem(): string {
        if (!upload) {
            const kind = detect(url)
            if (!kind) return 'Paste a video link.'
            if (kind === 'HTTPS required' || kind === 'Not a valid link')
                return 'Use a valid HTTPS link.'
        } else {
            if (!clip) return 'Choose an MP4 file.'
            if (!/\.mp4$/i.test(clip.name)) return 'Choose an MP4 file.'
            if (clip.size > MAX_BYTES) return 'Maximum file size is 20 MiB.'
            if (meta && meta.seconds > MAX_SECONDS)
                return 'Maximum duration is 60 seconds.'
            if (meta && meta.width * meta.height > MAX_PIXELS)
                return 'Maximum resolution is 1080 × 1920 pixels.'
        }
        if (mode === 'reconstruction' && allowed.length === 0)
            return 'Select each use the rights holder allows for reconstruction.'
        return ''
    }
    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault()
        if (sending.current) return
        const issue = problem()
        setRejection(undefined)
        setSaved('')
        if (issue) {
            setError(issue)
            return
        }
        const data = new FormData(e.currentTarget)
        data.delete('clip')
        if (upload && clip) data.set('clip', clip)
        else data.delete('clip')
        data.set('brand_id', brand)
        data.set('planner[kind]', selected?.platform ?? 'manual')
        if (profile) data.set('planner[profile_id]', profile)
        data.set('permission[allow_external_analysis]', profile ? '1' : '0')
        if (mode === 'reconstruction')
            allowed.forEach((u) => data.append('permission[uses][]', u))
        key.current ||= crypto.randomUUID()
        sending.current = true
        setBusy(true)
        setError('')
        try {
            const next = await planApi<CloneJob>('/v1/clone', data, 'POST', key.current)
            key.current = ''
            update(next)
            show(next.id)
        } catch (err) {
            const failure = err as Error & { status?: number; body?: Rejection }
            setError(failure.message)
            setRejection(failure.body)
        } finally {
            sending.current = false
            setBusy(false)
        }
    }
    async function act(action: string, payload: Record<string, unknown> = {}) {
        if (!job || sending.current) return
        sending.current = true
        setBusy(true)
        setError('')
        try {
            const next = await planApi<CloneJob>(job.status_url + '/' + action, {
                ...payload,
                brand_id: brand,
            })
            setDetail(next)
            update(next)
        } catch (err) {
            setError((err as Error).message)
        } finally {
            sending.current = false
            setBusy(false)
        }
    }
    async function bookmark() {
        if (!rejection?.reference || sending.current) return
        const expires = (
            dialog.current?.querySelector<HTMLInputElement>(
                '[name="permission[expires_on]"]',
            )?.value || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
        )
        sending.current = true
        setBusy(true)
        try {
            await planApi('/v1/research', {
                brand_id: brand,
                title: rejection.reference.kind + ' reference',
                platform: rejection.reference.platform,
                method: 'bookmark',
                url: rejection.reference.canonical ?? url.trim(),
                purpose: 'attribution',
                provenance: 'Attribution bookmark saved from Clone',
                observed_on: new Date().toISOString().slice(0, 10),
                expires_on: expires,
            })
            setSaved(
                'Attribution bookmark saved in Research. A bookmark cannot be analyzed; upload an authorized MP4 to clone it.',
            )
            setError('')
            setRejection(undefined)
        } catch (err) {
            setError((err as Error).message)
        } finally {
            sending.current = false
            setBusy(false)
        }
    }
    const kind = detect(url)
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10)

    return createPortal(
        <dialog
            ref={dialog}
            className="clone-dialog"
            aria-labelledby="clone-heading"
            onClose={close}
            onPaste={pasted}
        >
            <div className="clone-title">
                <h1 id="clone-heading">{job ? 'Clone activity' : 'Clone a video'}</h1>
                <button type="button" aria-label="Close" onClick={dismiss}>
                    <X size={18} />
                </button>
            </div>
            {job ? (
                <section aria-labelledby="clone-heading">
                    <p className="clone-job-title">
                        {job.title} · {job.kind} · attempt {job.attempt}
                    </p>
                    <p className="clone-state" aria-live="polite">
                        {busy ? 'Working…' : describe(job)}
                    </p>
                    <Stages job={job} />
                    {job.error && (
                        <p role="alert" data-code={job.error_code ?? undefined}>
                            {job.error}
                            {job.resets_at && ' Resets ' + when(job.resets_at) + '.'}
                        </p>
                    )}
                    {job.notices.map((n) => (
                        <p key={n} className="clone-notice">
                            {notices[n] ?? n}
                        </p>
                    ))}
                    {job.result && (
                        <a className="clone-result" href={job.result}>
                            Refine template
                        </a>
                    )}
                    {job.evidence && (
                        <CloneEvidenceViewer
                            key={job.id}
                            data={job.evidence}
                            src={'/v1/clone/' + job.id + '/media' + query}
                            send={(a, p) => void act(a, p)}
                            busy={busy}
                            external={job.external}
                            statusUrl={job.status_url}
                            query={query}
                            actions={job.actions}
                            language={job.language ?? 'auto'}
                        />
                    )}
                    <div className="clone-options">
                        {job.actions.includes('retry') && (
                            <button type="button" disabled={busy} onClick={() => act('retry')}>
                                <RotateCcw size={15} /> Retry
                            </button>
                        )}
                        {job.actions.includes('cancel') && (
                            <button type="button" disabled={busy} onClick={() => act('cancel')}>
                                Cancel job
                            </button>
                        )}
                        <button type="button" onClick={dismiss}>
                            Close · work continues
                        </button>
                        <button type="button" disabled={busy} onClick={() => show()}>
                            New clone
                        </button>
                    </div>
                </section>
            ) : (
                <form
                    onSubmit={submit}
                    onChange={() => {
                        key.current = ''
                    }}
                >
                    <p>
                        Study a reference you may use and turn its creative
                        formula into an original template.
                    </p>
                    <div className="clone-options" role="group" aria-label="Source">
                        {['URL', 'Upload'].map((text, i) => (
                            <button
                                type="button"
                                key={text}
                                aria-pressed={upload === !!i}
                                onClick={() => {
                                    setUpload(!!i)
                                    setError('')
                                    setRejection(undefined)
                                    key.current = ''
                                }}
                            >
                                {text}
                            </button>
                        ))}
                    </div>
                    {upload ? (
                        <div className="clone-upload">
                            <label
                                className="clone-drop"
                                data-dragging={dragging || undefined}
                                onDragEnter={(e) => {
                                    e.preventDefault()
                                    setDragging(true)
                                }}
                                onDragOver={(e) => e.preventDefault()}
                                onDragLeave={() => setDragging(false)}
                                onDrop={(e) => {
                                    e.preventDefault()
                                    setDragging(false)
                                    choose(e.dataTransfer.files[0])
                                }}
                            >
                                <UploadCloud size={24} aria-hidden="true" />
                                <span>
                                    {clip ? clip.name : 'Drop an MP4, paste a file or browse'}
                                </span>
                                <input
                                    className="sr-only"
                                    type="file"
                                    name="clip"
                                    ref={fileInput}
                                    accept="video/mp4,.mp4"
                                    aria-describedby="clone-limits"
                                    onChange={(e) => choose(e.target.files?.[0])}
                                />
                            </label>
                            {clip && (
                                <p className="clone-file" aria-live="polite">
                                    {clip.name} · {(clip.size / 1048576).toFixed(1)} MiB
                                    {meta &&
                                        ` · ${meta.seconds.toFixed(1)} s · ${meta.width} × ${meta.height}`}
                                </p>
                            )}
                            {clip && preview && (
                                <video
                                    muted
                                    playsInline
                                    preload="metadata"
                                    src={preview}
                                    aria-label="Selected video preview"
                                    onLoadedMetadata={(e) =>
                                        setMeta({
                                            seconds: e.currentTarget.duration,
                                            width: e.currentTarget.videoWidth,
                                            height: e.currentTarget.videoHeight,
                                        })
                                    }
                                />
                            )}
                        </div>
                    ) : (
                        <label>
                            Video link
                            <input
                                type="url"
                                ref={urlInput}
                                name="url"
                                inputMode="url"
                                autoComplete="off"
                                value={url}
                                placeholder="https://"
                                aria-describedby="clone-detected clone-limits"
                                aria-invalid={!!error && !upload}
                                onChange={(e) => {
                                    setUrl(e.target.value)
                                    setRejection(undefined)
                                }}
                            />
                            <output id="clone-detected" className="clone-detected">
                                {kind
                                    ? 'Detected: ' + kind
                                    : 'YouTube, Shorts, TikTok, Instagram or Facebook Reels, or a direct HTTPS MP4'}
                            </output>
                        </label>
                    )}
                    <small id="clone-limits">
                        Import limit: MP4, 20 MiB, 60 seconds, 1080 × 1920 pixels.
                        Links are retrieved only from approved exports after you
                        confirm permission.
                    </small>
                    <label>
                        Clone mode
                        <select name="mode" value={mode} onChange={(e) => setMode(e.target.value)}>
                            <option value="formula">Creative formula · new script and assets</option>
                            <option value="reconstruction">Authorized reconstruction</option>
                        </select>
                    </label>
                    <div className="clone-grid">
                        <label>
                            Style
                            <select name="style" defaultValue="auto">
                                <option value="auto">Automatic</option>
                                <option value="faceless">Faceless explainer</option>
                                <option value="flat_cartoon">Flat cartoon</option>
                                <option value="generative">Generative motion</option>
                            </select>
                        </label>
                        <label>
                            Language
                            <select name="language" defaultValue="auto">
                                <option value="auto">Automatic</option>
                                <option value="ms">Bahasa Melayu</option>
                                <option value="en">English</option>
                            </select>
                        </label>
                    </div>
                    <label>
                        Planner account
                        <select
                            name="planner_choice"
                            value={profile}
                            onChange={(e) => setProfile(e.target.value)}
                        >
                            <option value="">Local evidence · manual JSON import</option>
                            {profiles.map((p) => (
                                <option key={p.id} value={p.id} disabled={!selectable(p)}>
                                    {p.label} · {p.status}
                                </option>
                            ))}
                        </select>
                    </label>
                    <dl className="clone-summary">
                        <div>
                            <dt>Account status</dt>
                            <dd>{selected ? selected.status : 'Local only, always available'}</dd>
                        </div>
                        {selected?.state && (
                            <div>
                                <dt>Next step</dt>
                                <dd>{selected.state.remedy}</dd>
                            </div>
                        )}
                        {selected?.state?.reset_at && (
                            <div>
                                <dt>Usage resets</dt>
                                <dd>{when(selected.state.reset_at)}</dd>
                            </div>
                        )}
                        <div>
                            <dt>External data transfer</dt>
                            <dd>
                                {!selected
                                    ? 'None'
                                    : selected.platform === 'codex'
                                      ? 'Measurements and transcript text to ' + selected.label + ' on your ChatGPT plan · no frames'
                                      : 'Evidence you copy into ' + selected.label + ' when you run it'}
                            </dd>
                        </div>
                        <div>
                            <dt>Quote</dt>
                            <dd>No paid operation · RM 0.00</dd>
                        </div>
                    </dl>
                    <fieldset className="clone-rights">
                        <legend>Usage rights</legend>
                        <div className="clone-grid">
                            <label>
                                Rights basis
                                <select
                                    name="permission[basis]"
                                    value={basis}
                                    onChange={(e) => setBasis(e.target.value)}
                                >
                                    <option value="owner">I own the video</option>
                                    <option value="licensed">Licensed to me</option>
                                </select>
                            </label>
                            <label>
                                Permission expires
                                <input type="date" name="permission[expires_on]" required min={tomorrow} />
                            </label>
                        </div>
                        {(mode === 'reconstruction' || basis === 'licensed') && (
                            <label>
                                Rights documentation reference
                                <input
                                    required
                                    name="permission[evidence]"
                                    minLength={10}
                                    maxLength={400}
                                    placeholder="Licence or agreement reference"
                                />
                            </label>
                        )}
                        {mode === 'reconstruction' && (
                            <fieldset className="clone-uses">
                                <legend>Allowed uses for reconstruction</legend>
                                {uses.map((u) => (
                                    <label key={u}>
                                        <input
                                            type="checkbox"
                                            checked={allowed.includes(u)}
                                            onChange={(e) =>
                                                setAllowed((old) =>
                                                    e.target.checked
                                                        ? [...old, u]
                                                        : old.filter((x) => x !== u),
                                                )
                                            }
                                        />
                                        {u[0].toUpperCase() + u.slice(1)}
                                    </label>
                                ))}
                                <small>Unselected elements are flagged for replacement.</small>
                            </fieldset>
                        )}
                        <label className="clone-consent">
                            <input required name="authorized" type="checkbox" value="1" />
                            <span>
                                I have permission to retrieve and analyze this video
                                {mode === 'reconstruction' ? ' and reconstruct the selected elements' : ''}
                                {profile ? ' and to share its evidence with this planner' : ''}.
                            </span>
                        </label>
                    </fieldset>
                    <button className="primary" disabled={busy}>
                        {busy ? 'Submitting…' : 'Analyze video'}
                    </button>
                </form>
            )}
            {error && (
                <div className="clone-error" role="alert" data-code={rejection?.code}>
                    <p>{error}</p>
                    {!job && rejection?.offers && (
                        <div className="clone-options">
                            {rejection.offers.includes('upload') && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setUpload(true)
                                        setError('')
                                        setRejection(undefined)
                                    }}
                                >
                                    <UploadCloud size={15} /> Upload a file instead
                                </button>
                            )}
                            {rejection.offers.includes('bookmark') && rejection.reference && (
                                <button type="button" disabled={busy} onClick={bookmark}>
                                    <Bookmark size={15} /> Save attribution bookmark
                                </button>
                            )}
                        </div>
                    )}
                </div>
            )}
            <p className="clone-saved" aria-live="polite">
                {saved}
            </p>
            {jobs.length > 0 && (
                <details className="clone-recent">
                    <summary>Recent activity ({jobs.length})</summary>
                    {jobs.map((j) => (
                        <button type="button" key={j.id} onClick={() => show(j.id)}>
                            {j.title} · {describe(j)}
                        </button>
                    ))}
                </details>
            )}
        </dialog>,
        document.body,
    )
}
