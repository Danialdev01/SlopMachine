import { useEffect, useRef, useState } from 'react'
import { ListOrdered, ChevronDown, ArrowUp, ArrowDown } from 'lucide-react'
import { planApi } from '../../planApi'
import '../../../css/topic-queue.css'

type Candidate = {
    id: string
    title: string
    language: string
    kind: string
    state: string
    total: number | null
    score: Record<string, { points: number; why: string }> | null
    citations: { url?: string; report_id?: string }[]
    claims: { text: string; reviewed: boolean }[]
    invented: string[]
    hold_reason: string | null
    simulated: boolean
    flagged: boolean
    unresolved: boolean
    queue_position: number | null
    expires_at: string | null
    selection: { why: string } | null
}
const kinds: Record<string, string> = {
    owner: 'Your idea',
    ai: 'Local suggestion',
    news: 'News',
    rss: 'Feed',
    website: 'Website',
    analytics: 'Analytics',
}
const languages: Record<string, string> = {
    ms: 'Bahasa Melayu',
    en: 'English',
}
/** Up to five non-empty lines of a textarea, as the server accepts. */
const lines = (form: HTMLFormElement, name: string) =>
    String(new FormData(form).get(name) ?? '')
        .split('\n')
        .map((v) => v.trim().slice(0, 200))
        .filter(Boolean)
        .slice(0, 5)
type Source = { id: string; title: string; kind: string; language: string }
export function TopicQueue({
    brandId,
    revisionId,
}: {
    brandId: string
    revisionId?: string
}) {
    const [topics, setTopics] = useState<Candidate[]>([])
    const [sources, setSources] = useState<Source[]>([])
    const [error, setError] = useState('')
    const [status, setStatus] = useState('')
    const [busy, setBusy] = useState(false)
    const [language, setLanguage] = useState('ms')
    const [history, setHistory] = useState(false)
    const generation = useRef(0)
    const list = useRef<HTMLDivElement>(null)
    // Reordering disables and moves the pressed button, so focus is put back once the queue settles.
    const refocus = useRef<{ id: string; step: number } | null>(null)
    async function refresh() {
        const token = ++generation.current
        const [rows, feeds] = await Promise.all([
            planApi<Candidate[]>('/v1/topics?brand_id=' + brandId),
            planApi<Source[]>('/v1/topics/sources?brand_id=' + brandId),
        ])
        if (token === generation.current) {
            setTopics(rows)
            setSources(feeds)
        }
    }
    useEffect(() => {
        refresh().catch((e) => setError(e.message))
        return () => {
            generation.current++
        }
    }, [brandId])
    useEffect(() => {
        const target = refocus.current
        if (busy || !target) return
        refocus.current = null
        const row = list.current?.querySelector(`[data-topic="${target.id}"]`)
        const same = row?.querySelector<HTMLButtonElement>(
            `[data-step="${target.step}"]:not(:disabled)`,
        )
        ;(
            same ??
            row?.querySelector<HTMLButtonElement>('[data-step]:not(:disabled)')
        )?.focus()
    }, [busy, topics])
    async function update(
        path: string,
        data: Record<string, unknown>,
        method = 'POST',
        form?: HTMLFormElement,
        done?: string,
    ) {
        setBusy(true)
        setError('')
        setStatus('')
        try {
            await planApi(
                '/v1/topics' + path,
                { brand_id: brandId, ...data },
                method,
            )
            form?.reset()
            await refresh()
            setStatus(
                done
                    ? done
                    : path === '/rank'
                      ? 'Scores updated.'
                      : path === '/discover'
                        ? 'Discovery complete. Duplicate suggestions are merged.'
                        : 'Queue updated.',
            )
        } catch (e) {
            setError((e as Error).message)
        } finally {
            setBusy(false)
        }
    }
    const visible = topics.filter((t) =>
        history ? t.state !== 'available' : t.state === 'available',
    )
    const queue = topics
        .filter(
            (t) =>
                t.state === 'available' &&
                t.kind === 'owner' &&
                t.queue_position !== null,
        )
        .sort((a, b) => Number(a.queue_position) - Number(b.queue_position))
        .map((t) => t.id)
    function move(t: Candidate, step: number) {
        const position = queue.indexOf(t.id) + 1 + step
        refocus.current = { id: t.id, step }
        update(
            '/' + t.id + '/position',
            { position },
            'PATCH',
            undefined,
            `Moved “${t.title}” to position ${position} of ${queue.length}.`,
        )
    }
    return (
        <details className="cal-panel topic-queue">
            <summary>
                <ListOrdered size={19} /> Topic queue <ChevronDown size={16} />
            </summary>
            <fieldset className="cal-wrap" disabled={busy}>
                <form
                    className="cal-line"
                    onSubmit={(e) => {
                        e.preventDefault()
                        const form = e.currentTarget
                        update(
                            '',
                            {
                                title: new FormData(form).get('title'),
                                language,
                                invented: lines(form, 'invented'),
                            },
                            'POST',
                            form,
                        )
                    }}
                >
                    <label>
                        Original topic
                        <input
                            name="title"
                            required
                            maxLength={200}
                            minLength={2}
                        />
                    </label>
                    <label>
                        Language
                        <select
                            value={language}
                            onChange={(e) => setLanguage(e.target.value)}
                        >
                            <option value="ms">Bahasa Melayu</option>
                            <option value="en">English</option>
                        </select>
                    </label>
                    <button className="cal-primary">Add topic</button>
                    <details className="topic-notes">
                        <summary>Invented details (optional)</summary>
                        <label>
                            What is made up for the story, one per line
                            <textarea
                                name="invented"
                                rows={3}
                                maxLength={1000}
                            />
                        </label>
                    </details>
                </form>
                <details>
                    <summary>Find topics from sources</summary>
                    <div className="cal-line">
                        <button
                            type="button"
                            onClick={() =>
                                update('/discover', {
                                    language,
                                    kind: 'suggest',
                                })
                            }
                        >
                            Suggest locally
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                update('/discover', {
                                    language,
                                    kind: 'analytics',
                                })
                            }
                        >
                            Use analytics
                        </button>
                    </div>
                    <p>
                        Only approved HTTPS sources can be fetched. Review the
                        citations before approving claims.
                    </p>
                    <form
                        className="cal-line"
                        onSubmit={(e) => {
                            e.preventDefault()
                            const form = e.currentTarget
                            const f = new FormData(form)
                            update(
                                '/sources',
                                {
                                    title: f.get('title'),
                                    url: f.get('url'),
                                    kind: f.get('kind'),
                                    language,
                                },
                                'POST',
                                form,
                            )
                        }}
                    >
                        <label>
                            Source name
                            <input name="title" required maxLength={120} />
                        </label>
                        <label>
                            Address
                            <input
                                name="url"
                                type="url"
                                required
                                pattern="https://.+"
                                maxLength={2048}
                            />
                        </label>
                        <label>
                            Source type
                            <select name="kind">
                                <option value="rss">Feed</option>
                                <option value="website">Website</option>
                                <option value="news">News</option>
                            </select>
                        </label>
                        <button>Add source</button>
                    </form>
                    {sources.map((s) => (
                        <div className="cal-line" key={s.id}>
                            <strong>
                                {s.title} · {s.kind}
                            </strong>
                            <button
                                type="button"
                                onClick={() =>
                                    update('/discover', {
                                        language: s.language || language,
                                        kind: 'fetch',
                                        source_id: s.id,
                                    })
                                }
                            >
                                Check source
                            </button>
                        </div>
                    ))}
                </details>
                <div className="cal-line">
                    <strong>
                        {visible.length}{' '}
                        {history ? 'past selections and removals' : 'available'}
                    </strong>
                    <button type="button" onClick={() => setHistory(!history)}>
                        {history ? 'Show queue' : 'Show history'}
                    </button>
                    {!history && (
                        <button
                            type="button"
                            onClick={() =>
                                update('/rank', { revision_id: revisionId })
                            }
                        >
                            Score topics
                        </button>
                    )}
                </div>
            </fieldset>
            {error && <p role="alert">{error}</p>}
            <div aria-live="polite">{busy ? 'Updating queue…' : status}</div>
            {!history && visible.length === 0 && !busy && (
                <p>
                    The queue is empty. Scheduled slots wait until you add or
                    approve a topic.
                </p>
            )}
            <div ref={list}>
                {visible.map((t) => (
                    <article key={t.id} data-topic={t.id} className="cal-item">
                        <div className="cal-line">
                            <strong>{t.title}</strong>
                            <span>
                                {kinds[t.kind] ?? t.kind} ·{' '}
                                {languages[t.language] ?? t.language} ·{' '}
                                {t.state}
                            </span>
                        </div>
                        {queue.includes(t.id) && !history && (
                            <p>
                                Position {queue.indexOf(t.id) + 1} of{' '}
                                {queue.length} in your queue
                            </p>
                        )}
                        {history && t.selection?.why && (
                            <p>Why chosen: {t.selection.why}</p>
                        )}
                        {t.expires_at && <p>Expires {t.expires_at} UTC</p>}
                        {!!t.simulated && <p>Simulated evidence only</p>}
                        {!!(t.hold_reason || t.flagged || t.unresolved) && (
                            <p>
                                {t.hold_reason ||
                                    'Check this topic before production.'}
                            </p>
                        )}
                        {t.citations.map((c, i) => (
                            <p key={i}>
                                {c.url?.startsWith('https://') ? (
                                    <a
                                        href={c.url}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        {c.url}
                                    </a>
                                ) : (
                                    'Analytics report ' + c.report_id
                                )}
                            </p>
                        ))}
                        {t.claims.map((c, i) => (
                            <p key={i}>
                                {c.reviewed ? 'Reviewed' : 'Unverified'} ·{' '}
                                {c.text}
                            </p>
                        ))}
                        {t.invented.map((text, i) => (
                            <p key={i}>Invented · {text}</p>
                        ))}
                        {t.score && (
                            <details>
                                <summary>Score {t.total} / 1000</summary>
                                {Object.entries(t.score).map(([name, c]) => (
                                    <p key={name}>
                                        <b>
                                            {name.replaceAll('_', ' ')} ·{' '}
                                            {c.points}
                                        </b>{' '}
                                        {c.why}
                                    </p>
                                ))}
                            </details>
                        )}
                        {!history && (
                            <div className="cal-line">
                                {queue.includes(t.id) &&
                                    [-1, 1].map((step) => {
                                        const Icon =
                                            step < 0 ? ArrowUp : ArrowDown
                                        const label =
                                            step < 0 ? 'Move up' : 'Move down'
                                        return (
                                            <button
                                                key={step}
                                                type="button"
                                                className="topic-move"
                                                data-step={step}
                                                aria-label={`${label}: ${t.title}`}
                                                disabled={
                                                    busy ||
                                                    queue.indexOf(t.id) + step <
                                                        0 ||
                                                    queue.indexOf(t.id) +
                                                        step >=
                                                        queue.length
                                                }
                                                onClick={() => move(t, step)}
                                            >
                                                <Icon size={16} aria-hidden />
                                                {label}
                                            </button>
                                        )
                                    })}
                                {!!(
                                    t.flagged ||
                                    t.unresolved ||
                                    t.claims.some((c) => !c.reviewed)
                                ) && (
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                            update('/' + t.id + '/review', {
                                                accept: true,
                                            })
                                        }
                                    >
                                        Approve after review
                                    </button>
                                )}
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                        update('/' + t.id + '/review', {
                                            accept: false,
                                        })
                                    }
                                >
                                    Reject
                                </button>
                            </div>
                        )}
                    </article>
                ))}
            </div>
        </details>
    )
}
