import { ArrowRight, ChevronDown } from 'lucide-react'
import { useEffect, useState } from 'react'
import { planApi } from '../../planApi'
import { AiPicker, AskAi } from './Ai'
import { CopyButton, Problem, Progress, Select } from './parts'
import {
    active,
    clock,
    human,
    opens,
    spoken,
    withHook,
    words,
    type FilmPlan,
    type Shot,
    type Step,
    type StepProps,
} from './types'

type Changed = { version: number; plan: FilmPlan }

/** Step 2: the AI writes it (or the owner pastes a reply), then the owner edits it. */
export function Draft({
    data,
    film,
    act,
    busy,
    go,
    ai,
    ask,
    show,
    errors,
    changed,
    change,
    save,
    pasting,
    setPasting,
}: StepProps & {
    /** Open a step without saving first: the save has just happened. */
    show: (step: Step) => void
    errors: Record<string, string>
    changed?: Changed
    change: (changed?: Changed) => void
    save: (then?: () => void) => void
    pasting: boolean
    setPasting: (on: boolean) => void
}) {
    const job = film.job
    const working = active(job)
    const saved = data.writers.find((w) => w.id === film.writer)
    const writer =
        data.writers.find((w) => w.id === ai.writer) ??
        data.writers.find((w) => w.kind === 'manual')
    const manual = writer?.kind === 'manual'
    const choice = { writer: writer?.id, model: ai.model }
    const picker = (
        <AiPicker
            writers={data.writers}
            ai={ai}
            manual
            disabled={busy || working}
        />
    )
    const [template, setTemplate] = useState(
        film.template ?? data.templates.find((t) => t.ready)?.id ?? '',
    )

    if (working && job!.kind === 'draft')
        return (
            <Progress
                job={job!}
                title="Researching and writing"
                note={`${saved?.name ?? 'The AI'} is checking facts and writing the script. You can leave this page.`}
                cancel={() => act('cancel')}
                busy={busy}
            />
        )
    const failed = job?.kind === 'draft' && job.state === 'failed'
    const again = (
        <span className="create-choices">
            <button
                type="button"
                className="create-button"
                disabled={busy || working || !writer?.ready}
                onClick={() => act('draft', choice)}
            >
                Try again
            </button>
        </span>
    )
    const problem = failed && !manual && (
        <Problem action={again}>{job.error ?? 'The draft failed.'}</Problem>
    )
    if (pasting || (manual && !film.plan))
        return (
            <>
            {!film.plan && (
                <div className="create-pick">
                    {picker}
                    <p className="create-note">
                        {data.writers.some((w) => w.ready && w.kind !== 'manual')
                            ? 'Choose a connected AI to write the draft here, or copy the prompt yourself.'
                            : 'Connect an AI to write the draft here, or copy the prompt yourself.'}
                    </p>
                </div>
            )}
            <Paste
                film={film}
                error={errors.reply}
                busy={busy}
                send={(reply) =>
                    act('import', { reply }, () => {
                        change(undefined)
                        setPasting(false)
                    })
                }
                back={film.plan ? () => setPasting(false) : undefined}
            />
            </>
        )
    if (!film.plan)
        return (
            <>
                {picker}
                {problem}
                {!problem && (
                    <section className="create-empty">
                        <h2>
                            {job?.state === 'cancelled'
                                ? 'Writing was cancelled'
                                : 'No draft yet'}
                        </h2>
                        <p>
                            {writer?.name ?? 'The AI'} will check the facts,
                            suggest three openings and write every shot.
                        </p>
                        <button
                            type="button"
                            className="primary"
                            disabled={busy || !writer?.ready}
                            onClick={() => act('draft', choice)}
                        >
                            Research and write the draft
                        </button>
                    </section>
                )}
            </>
        )

    const plan = changed?.plan ?? film.plan
    const edit = (next: FilmPlan) =>
        change({ version: changed?.version ?? film.version, plan: next })
    const set = (part: Partial<FilmPlan>) => edit({ ...plan, ...part })
    const setShot = (index: number, part: Partial<Shot>) =>
        set({
            shots: plan.shots.map((s, i) =>
                i === index ? { ...s, ...part } : s,
            ),
        })
    const count = plan.shots.reduce((n, s) => n + words(s.line), 0)
    const length = spoken(count)
    const bad = plan.shots.findIndex((s) => !fits(s.line))
    const conflict =
        !!errors.plan && !!changed && changed.version !== film.version
    const chosen = data.templates.find((t) => t.id === template)
    const drawn = film.previews.length > 0 && !film.preview_stale && !changed
    const proceed = () =>
        save(() => {
            const draw = () =>
                drawn
                    ? show('preview')
                    : act('preview', {}, () => show('preview'))
            if (film.template === template) draw()
            else act('template', { template }, draw)
        })
    return (
        <form
            className="create-draft"
            aria-label="Draft"
            onSubmit={(e) => {
                e.preventDefault()
                save()
            }}
        >
            {problem}
            <AskAi
                task="script"
                {...{ data, film, act, busy, ai, ask }}
            />
            {working && (
                <p className="create-note">
                    You can edit again when the{' '}
                    {job!.kind === 'ask'
                        ? 'AI'
                        : job!.kind === 'video'
                          ? 'video'
                          : 'preview'}{' '}
                    is done.
                </p>
            )}
            <div className="create-columns">
                <fieldset className="create-script" disabled={working}>
                    <legend className="sr-only">Script and storyboard</legend>
                    <section aria-labelledby="hooks">
                        <h2 id="hooks">Choose the opening</h2>
                        <div className="create-hooks">
                            {plan.hooks.map((hook, i) => (
                                <label key={i}>
                                    <input
                                        type="radio"
                                        name="hook"
                                        value={i}
                                        checked={plan.hook === i}
                                        onChange={() => edit(withHook(plan, i))}
                                    />
                                    <span>{hook.text}</span>
                                </label>
                            ))}
                        </div>
                        {!opens(plan) && (
                            <p className="create-note">
                                Shot 1 no longer starts with this opening.{' '}
                                <button
                                    type="button"
                                    className="create-text"
                                    onClick={() =>
                                        edit(withHook(plan, plan.hook))
                                    }
                                >
                                    Put it back
                                </button>
                            </p>
                        )}
                    </section>
                    <section aria-labelledby="script">
                        <div className="create-script-head">
                            <h2 id="script">Script and storyboard</h2>
                            <p>
                                <strong>{count}</strong> words, about{' '}
                                <strong>{clock(length)}</strong> of{' '}
                                {clock(film.seconds)}
                            </p>
                        </div>
                        <ol className="create-shots">
                            {plan.shots.map((shot, i) => (
                                <ShotRow
                                    key={i}
                                    index={i}
                                    shot={shot}
                                    plan={plan}
                                    vocabulary={data.vocabulary}
                                    set={(part) => setShot(i, part)}
                                />
                            ))}
                        </ol>
                    </section>
                    <section aria-labelledby="post" className="create-post">
                        <h2 id="post">Post text</h2>
                        <label>
                            Title
                            <input
                                name="plan_title"
                                required
                                maxLength={100}
                                list="titles"
                                value={plan.title}
                                onChange={(e) => set({ title: e.target.value })}
                            />
                            <datalist id="titles">
                                {plan.titles.map((t) => (
                                    <option key={t} value={t} />
                                ))}
                            </datalist>
                        </label>
                        <label>
                            Caption
                            <textarea
                                name="caption"
                                rows={3}
                                maxLength={1500}
                                value={plan.caption}
                                onChange={(e) =>
                                    set({ caption: e.target.value })
                                }
                            />
                        </label>
                        <label>
                            Hashtags
                            <input
                                name="hashtags"
                                value={plan.hashtags.join(' ')}
                                onChange={(e) =>
                                    set({
                                        hashtags: e.target.value.split(' '),
                                    })
                                }
                            />
                        </label>
                    </section>
                </fieldset>
                <Findings plan={plan} data={data} />
            </div>
            <section className="create-template" aria-labelledby="template">
                <div>
                    <h2 id="template">Template</h2>
                    <p>More templates will show up here.</p>
                </div>
                <div className="create-hooks">
                    {data.templates.map((t) => (
                        <label key={t.id}>
                            <input
                                type="radio"
                                name="template"
                                value={t.id}
                                disabled={!t.ready || working}
                                checked={template === t.id}
                                onChange={() => setTemplate(t.id)}
                            />
                            <span>
                                <strong>{t.name}</strong>
                                <small>{t.reason ?? t.about}</small>
                            </span>
                        </label>
                    ))}
                </div>
            </section>
            <div className="create-bar">
                {errors.plan && (
                    <Problem
                        action={
                            conflict && (
                                <span className="create-choices">
                                    <button
                                        type="button"
                                        className="create-button"
                                        onClick={() => change(undefined)}
                                    >
                                        Use the latest
                                    </button>
                                    <button
                                        type="button"
                                        className="create-button"
                                        disabled={busy}
                                        onClick={() =>
                                            act(
                                                'plan',
                                                { plan, version: film.version },
                                                () => change(undefined),
                                                'put',
                                            )
                                        }
                                    >
                                        Keep mine
                                    </button>
                                </span>
                            )
                        }
                    >
                        {conflict
                            ? 'This draft was changed in another window. Your edits are not saved.'
                            : errors.plan}
                    </Problem>
                )}
                <p
                    aria-live="polite"
                    data-hint={(bad < 0 && !changed) || undefined}
                >
                    {bad >= 0
                        ? `Shot ${bad + 1} needs 2 to 40 words.`
                        : changed
                          ? 'You have unsaved changes.'
                          : drawn
                            ? 'The preview matches this draft.'
                            : 'Next, see a still of every shot.'}
                </p>
                {!manual && !changed && (
                    <button
                        type="button"
                        className="create-button"
                        disabled={busy || working || !writer?.ready}
                        onClick={() => {
                            if (
                                confirm(
                                    'Write a whole new draft? It replaces this script and storyboard.',
                                )
                            )
                                act('draft', choice)
                        }}
                    >
                        Start over
                    </button>
                )}
                {manual && !changed && (
                    <button
                        type="button"
                        className="create-button"
                        disabled={busy || working}
                        onClick={() => setPasting(true)}
                    >
                        Paste a new reply
                    </button>
                )}
                {changed && (
                    <>
                        <button
                            type="button"
                            className="create-button"
                            disabled={busy}
                            onClick={() => {
                                if (confirm('Discard your changes?'))
                                    change(undefined)
                            }}
                        >
                            Discard
                        </button>
                        <button
                            className="create-button"
                            disabled={busy || working || bad >= 0}
                        >
                            {busy ? 'Saving…' : 'Save'}
                        </button>
                    </>
                )}
                <button
                    type="button"
                    className="primary"
                    disabled={busy || working || bad >= 0 || !chosen?.ready}
                    onClick={proceed}
                >
                    {drawn ? 'Go to preview' : 'Draw the preview'}
                    <ArrowRight size={17} aria-hidden="true" />
                </button>
            </div>
        </form>
    )
}

const fits = (line: string) => words(line) >= 2 && words(line) <= 40

function ShotRow({
    index,
    shot,
    plan,
    vocabulary: v,
    set,
}: {
    index: number
    shot: Shot
    plan: FilmPlan
    vocabulary: Record<string, string[]>
    set: (part: Partial<Shot>) => void
}) {
    const n = index + 1
    const name = (id: string) => plan.cast.find((c) => c.id === id)?.name || id
    return (
        <li>
            <div className="create-shot-name">
                <b>{n}</b>
                <span>{shot.beat}</span>
            </div>
            <div className="create-shot">
                <textarea
                    className="create-line"
                    name={`line-${n}`}
                    aria-label={`Shot ${n} narration`}
                    aria-invalid={!fits(shot.line)}
                    rows={2}
                    maxLength={400}
                    value={shot.line}
                    onChange={(e) => set({ line: e.target.value })}
                />
                <textarea
                    className="create-visual"
                    name={`visual-${n}`}
                    aria-label={`Shot ${n} picture`}
                    rows={2}
                    maxLength={300}
                    placeholder="What we see"
                    value={shot.visual}
                    onChange={(e) => set({ visual: e.target.value })}
                />
                <details>
                    <summary>
                        <span>
                            {human(shot.set)}, {shot.time.replaceAll('_', ' ')},{' '}
                            {shot.camera.framing} shot
                        </span>
                        <span className="create-change">
                            Change
                            <span className="sr-only"> shot {n} scene</span>
                            <ChevronDown size={14} aria-hidden="true" />
                        </span>
                    </summary>
                    <div className="create-fields">
                        <Select
                            label="Place"
                            value={shot.set}
                            options={v.set}
                            set={(set_) => set({ set: set_ })}
                        />
                        <Select
                            label="Time"
                            value={shot.time}
                            options={v.time}
                            set={(time) => set({ time })}
                        />
                        <Select
                            label="Framing"
                            value={shot.camera.framing}
                            options={v.framing}
                            set={(framing) =>
                                set({ camera: { ...shot.camera, framing } })
                            }
                        />
                        <Select
                            label="Camera move"
                            value={shot.camera.move}
                            options={v.move}
                            set={(move) =>
                                set({ camera: { ...shot.camera, move } })
                            }
                        />
                        {shot.actors.map((actor, i) => {
                            const put = (part: object) =>
                                set({
                                    actors: shot.actors.map((a, j) =>
                                        j === i ? { ...a, ...part } : a,
                                    ),
                                })
                            return [
                                <Select
                                    key={actor.id + 'mood'}
                                    label={name(actor.id) + ' feels'}
                                    value={actor.mood}
                                    options={v.mood}
                                    set={(mood) => put({ mood })}
                                />,
                                <Select
                                    key={actor.id + 'action'}
                                    label={name(actor.id) + ' does'}
                                    value={actor.action}
                                    options={v.action}
                                    set={(action) => put({ action })}
                                />,
                            ]
                        })}
                        <label className="create-wide">
                            How the voice says it
                            <input
                                name={`direction-${n}`}
                                maxLength={80}
                                value={shot.direction}
                                onChange={(e) =>
                                    set({ direction: e.target.value })
                                }
                            />
                        </label>
                    </div>
                </details>
            </div>
        </li>
    )
}

/** What the writer found, so the owner can judge it before approving anything. */
function Findings({
    plan,
    data,
}: {
    plan: FilmPlan
    data: StepProps['data']
}) {
    const { idea } = plan
    const story = data.stories.find((s) => s.id === plan.story)
    const site = (url: string) => {
        try {
            return new URL(url).hostname.replace(/^www\./, '')
        } catch {
            return ''
        }
    }
    return (
        <section className="create-findings" aria-label="Research">
            <section>
                <h2>The idea</h2>
                <p className="create-summary">{idea.summary}</p>
                {idea.mechanism && <p>{idea.mechanism}</p>}
                {idea.imagined && (
                    <p className="create-flag">This story is imagined.</p>
                )}
                {story && (
                    <p>
                        <strong>{story.label}.</strong> {story.about}
                    </p>
                )}
            </section>
            <section>
                <h3>Facts</h3>
                {idea.facts.length ? (
                    <ul>
                        {idea.facts.map((f, i) => (
                            <li key={i}>
                                {f.text}{' '}
                                {/^https?:/.test(f.source) && site(f.source) ? (
                                    <a
                                        href={f.source}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        {site(f.source)}
                                    </a>
                                ) : (
                                    <em>No source</em>
                                )}
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p>The draft lists no facts.</p>
                )}
            </section>
            {idea.unverified.length > 0 && (
                <section className="create-check">
                    <h3>Check these yourself</h3>
                    <ul>
                        {idea.unverified.map((t, i) => (
                            <li key={i}>{t}</li>
                        ))}
                    </ul>
                </section>
            )}
            {idea.invented.length > 0 && (
                <section>
                    <h3>Made up for the story</h3>
                    <ul>
                        {idea.invented.map((t, i) => (
                            <li key={i}>{t}</li>
                        ))}
                    </ul>
                </section>
            )}
        </section>
    )
}

function Paste({
    film,
    error,
    busy,
    send,
    back,
}: {
    film: StepProps['film']
    error?: string
    busy: boolean
    send: (reply: string) => void
    back?: () => void
}) {
    const [prompt, setPrompt] = useState('')
    const [failed, setFailed] = useState('')
    const [tries, setTries] = useState(0)
    const [reply, setReply] = useState('')
    useEffect(() => {
        let gone = false
        setFailed('')
        planApi<{ prompt: string }>(`/v1/films/${film.id}/prompt`).then(
            (r) => gone || setPrompt(r.prompt),
            (e: Error) => gone || setFailed(e.message),
        )
        return () => {
            gone = true
        }
    }, [film.id, tries])
    return (
        <form
            className="create-paste"
            onSubmit={(e) => {
                e.preventDefault()
                send(reply)
            }}
        >
            <section>
                <div className="create-script-head">
                    <h2>1. Copy the prompt into your chat app</h2>
                    {prompt && <CopyButton text={prompt} label="Copy prompt" />}
                </div>
                {film.images.length > 0 && (
                    <p>
                        Attach your {film.images.length === 1 ? 'picture' : `${film.images.length} pictures`}{' '}
                        in the same message.
                    </p>
                )}
                {failed ? (
                    <Problem
                        action={
                            <button
                                type="button"
                                className="create-button"
                                onClick={() => setTries(tries + 1)}
                            >
                                Try again
                            </button>
                        }
                    >
                        {failed}
                    </Problem>
                ) : (
                    <textarea
                        className="create-prompt"
                        aria-label="Prompt"
                        name="prompt"
                        readOnly
                        rows={7}
                        aria-busy={!prompt}
                        value={prompt || 'Preparing the prompt…'}
                    />
                )}
            </section>
            <section>
                <h2 id="reply">2. Paste the whole reply</h2>
                <textarea
                    className="create-prompt"
                    name="reply"
                    aria-labelledby="reply"
                    aria-invalid={!!error}
                    required
                    rows={10}
                    spellCheck={false}
                    placeholder="The reply starts with { and ends with }"
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                />
                {error && <Problem>{error}</Problem>}
            </section>
            <div className="create-bar">
                <p data-hint>You can edit everything afterwards.</p>
                {back && (
                    <button
                        type="button"
                        className="create-button"
                        onClick={back}
                    >
                        Keep the current draft
                    </button>
                )}
                <button className="primary" disabled={busy || !reply.trim()}>
                    {busy ? 'Checking…' : 'Use this draft'}
                    <ArrowRight size={17} aria-hidden="true" />
                </button>
            </div>
        </form>
    )
}
