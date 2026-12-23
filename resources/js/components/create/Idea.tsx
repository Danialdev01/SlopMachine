import { Link, router, useForm } from '@inertiajs/react'
import { ArrowRight, ImagePlus, Plus, Sparkles, Trash2, Undo2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useStudio } from '../../context'
import { Problem, Progress } from './parts'
import { SkillPicker } from './SkillPicker'
import { StylePicker } from './StylePicker'
import { active, type Act, type Ai, type CreateData, type Film, type Writer } from './types'

const lengths: [number, string][] = [
    [30, '30 s'],
    [45, '45 s'],
    [60, '1 min'],
    [90, '1½ min'],
    [120, '2 min'],
    [180, '3 min'],
]
const kinds: [Writer['kind'], string][] = [
    ['subscription', 'Your subscriptions'],
    ['api', 'API keys'],
    ['manual', 'Any chat app'],
]

/** The owner lifts this block in Settings, not in AI providers. */
const setting = (reason: string | null) => /Settings/.test(reason ?? '')

export function Idea({
    data,
    film,
    act,
    busy,
    ai,
    next,
    guard,
}: {
    data: CreateData
    film: Film | null
    act: Act
    busy: boolean
    /** The choice shared with the other steps. */
    ai: Ai
    /** Called once the idea is saved. */
    next: (film: Film, manual: boolean) => void
    /** Told whether there is unsaved typing. */
    guard: (unsaved: boolean) => void
}) {
    const { pagePaths, brand } = useStudio()
    const { writers, limits } = data
    const first = writers.find((w) => w.ready)
    const form = useForm<{
        title: string
        description: string
        language: string
        seconds: number
        links: string[]
        images: File[]
        keep: string[]
        writer: string
        model: string
        style: string | null
        template: string
    }>({
        title: film?.title ?? '',
        description:
            film?.description ??
            new URLSearchParams(location.search).get('about')?.slice(0, 200) ??
            '',
        language: film?.language ?? (brand.locale.startsWith('ms') ? 'ms' : 'en'),
        seconds: film?.seconds ?? 60,
        links: film?.links.length ? film.links : [''],
        images: [],
        keep: film?.images.map((i) => i.id) ?? [],
        writer: ai.writer || (first?.id ?? ''),
        model: ai.writer ? ai.model : (first?.models[0]?.id ?? ''),
        style: film?.style ?? null,
        template:
            film?.template ??
            [data.lastTemplate, 'explainer', 'animated_3d', 'orbital']
                .map((id) => data.templates.find((t) => t.id === id && t.ready))
                .find(Boolean)?.id ??
            '',
    })
    const { data: idea, setData, errors } = form
    useEffect(() => {
        if (film?.writer) form.setDefaults({ writer: film.writer, model: film.model ?? '' })
    }, [film?.writer, film?.model])
    useEffect(() => {
        guard(form.isDirty)
        return () => guard(false)
    }, [form.isDirty, guard])
    const [refused, setRefused] = useState('')
    const [over, setOver] = useState(false)
    const picker = useRef<HTMLInputElement>(null)
    const added = useMemo(
        () =>
            idea.images.map((file) => ({
                file,
                url: URL.createObjectURL(file),
            })),
        [idea.images],
    )
    useEffect(
        () => () => added.forEach((a) => URL.revokeObjectURL(a.url)),
        [added],
    )
    const kept = film?.images.filter((i) => idea.keep.includes(i.id)) ?? []
    const room = limits.images - kept.length - idea.images.length
    const writer = writers.find((w) => w.id === idea.writer)
    const orbital = idea.template === 'orbital'
    const working = active(film?.job ?? null)
    const add = (list: FileList | null) => {
        const files = [...(list ?? [])]
        const good = files.filter(
            (f) =>
                /^image\/(png|jpeg|webp)$/.test(f.type) &&
                f.size <= limits.image_mb * 1048576,
        )
        setRefused(
            good.length < files.length
                ? `Use PNG, JPEG or WebP pictures up to ${limits.image_mb} MB.`
                : good.length > room
                  ? `You can add up to ${limits.images} pictures.`
                  : '',
        )
        setData('images', [...idea.images, ...good.slice(0, room)])
        if (picker.current) picker.current.value = ''
    }
    const pick = (w: Writer, model = w.models[0]?.id ?? '') => {
        setData((d) => ({ ...d, writer: w.id, model }))
        ai.set(w.id, model)
    }
    const problem = (key: string) =>
        Object.entries(errors).find(
            ([k]) => k === key || k.startsWith(key + '.'),
        )?.[1]
    const other =
        (errors as Record<string, string>).film ??
        (errors as Record<string, string>).brand_id

    const improving = film?.job?.task === 'idea' ? film.job : null
    const before = improving?.state === 'succeeded' ? improving.before : null
    /** Improve with AI filled in the style while it was on Auto. */
    const picked =
        !!before && before.style == null && !!film?.style && idea.style === film.style
    /** Saves the idea first, so the AI and the owner always see the same one. */
    const submit = (after: (saved: Film) => void) => {
        const crossing =
            !!film?.plan &&
            !!film.template &&
            film.template !== idea.template &&
            (film.template === 'orbital' || idea.template === 'orbital')
        if (
            crossing &&
            !confirm(
                'Orbital has its own kind of draft. Switching skill deletes this draft, its designs and preview stills. Continue?',
            )
        )
            return
        form.transform((d) => ({
            ...d,
            description: d.description.trim() || d.title,
            brand_id: brand.id,
            links: d.links.map((l) => l.trim()).filter(Boolean),
        }))
        form.post('/v1/films' + (film ? `/${film.id}/idea` : ''), {
            forceFormData: true,
            preserveScroll: false,
            onSuccess: (page) => {
                const saved = (page.props.create as CreateData).film
                if (saved) after(saved)
            },
        })
    }
    const improve = () =>
        submit((saved) =>
            router.post(`/v1/films/${saved.id}/ask`, {
                brand_id: brand.id,
                task: 'idea',
                writer: idea.writer,
                model: idea.model,
            }),
        )

    return (
        <form
            className="create-idea"
            onSubmit={(e) => {
                e.preventDefault()
                submit((saved) => next(saved, writer?.kind === 'manual'))
            }}
        >
            <div className="create-main">
                {improving && working && (
                    <Progress
                        job={improving}
                        title="Improving your idea"
                        note="The AI is looking for a stronger angle. You can leave this page."
                        cancel={() => act('cancel')}
                        busy={busy}
                    />
                )}
                {improving?.state === 'failed' && (
                    <Problem>{improving.error ?? 'The AI failed.'}</Problem>
                )}
                <label className="create-title">
                    What is the video about?
                    <input
                        name="title"
                        pattern=".*\S.*"
                        title="Enter a title with at least one non-space character."
                        required
                        maxLength={100}
                        placeholder="Why manhole covers are round"
                        value={idea.title}
                        aria-invalid={!!problem('title')}
                        onChange={(e) => setData('title', e.target.value)}
                    />
                </label>
                {problem('title') && <p role="alert">{problem('title')}</p>}
                <label>
                    Describe it
                    <textarea
                        name="description"
                        required
                        rows={5}
                        maxLength={4000}
                        placeholder="The story you have in mind, who it is for, and anything it must include or avoid."
                        value={idea.description}
                        aria-invalid={!!problem('description')}
                        onChange={(e) => setData('description', e.target.value)}
                    />
                </label>
                {problem('description') && (
                    <p role="alert">{problem('description')}</p>
                )}
                <div className="create-improve">
                    <button
                        type="button"
                        className="create-button"
                        disabled={
                            form.processing ||
                            working ||
                            !idea.title.trim() ||
                            !writer?.ready ||
                            writer.kind === 'manual'
                        }
                        onClick={improve}
                    >
                        <Sparkles size={15} aria-hidden="true" />
                        Improve with AI
                    </button>
                    {before &&
                        (idea.description !== before.description ||
                            idea.style !== (before.style ?? null)) && (
                        <button
                            type="button"
                            className="create-button"
                            onClick={() =>
                                setData((d) => ({
                                    ...d,
                                    title: before.title,
                                    description: before.description,
                                    style: before.style ?? null,
                                }))
                            }
                        >
                            <Undo2 size={15} aria-hidden="true" />
                            Put mine back
                        </button>
                    )}
                    <small>
                        {!writer || writer.kind === 'manual'
                            ? 'Choose a connected AI under Who writes it to use this.'
                            : idea.style || idea.template !== 'explainer'
                              ? `${writer.name} rewrites the title and description.`
                              : `${writer.name} rewrites the title and description, and picks a style.`}
                    </small>
                </div>
                <SkillPicker
                    templates={data.templates}
                    value={idea.template}
                    change={(id) => setData('template', id)}
                    error={problem('template')}
                />
                {idea.template === 'explainer' && (
                    <StylePicker
                        styles={data.styles}
                        value={idea.style}
                        picked={picked}
                        change={(id) => setData('style', id)}
                    />
                )}
                <div className="create-pair">
                    <fieldset className="create-chips">
                        <legend>Language</legend>
                        {[
                            ['en', 'English'],
                            ['ms', 'Bahasa Melayu'],
                        ].map(([id, name]) => (
                            <label key={id}>
                                <input
                                    type="radio"
                                    name="language"
                                    value={id}
                                    checked={idea.language === id}
                                    onChange={() => setData('language', id)}
                                />
                                {name}
                            </label>
                        ))}
                    </fieldset>
                    {orbital ? (
                        <p className="create-fixed-length">
                            <strong>Length</strong>
                            <span>12.7 s, fixed by Orbital</span>
                        </p>
                    ) : (
                    <fieldset className="create-chips">
                        <legend>Length</legend>
                        {lengths.map(([seconds, name]) => (
                            <label key={seconds}>
                                <input
                                    type="radio"
                                    name="seconds"
                                    value={seconds}
                                    checked={idea.seconds === seconds}
                                    onChange={() => setData('seconds', seconds)}
                                />
                                {name}
                            </label>
                        ))}
                    </fieldset>
                    )}
                </div>
                <fieldset className="create-references">
                    <legend>
                        References <small>Optional</small>
                    </legend>
                    <ul className="create-pictures">
                        {kept.map((i) => (
                            <li key={i.id}>
                                <img src={i.url} alt={i.name} />
                                <button
                                    type="button"
                                    aria-label={'Remove ' + i.name}
                                    onClick={() =>
                                        setData(
                                            'keep',
                                            idea.keep.filter((k) => k !== i.id),
                                        )
                                    }
                                >
                                    <X size={14} />
                                </button>
                            </li>
                        ))}
                        {added.map((a, i) => (
                            <li key={a.url}>
                                <img src={a.url} alt={a.file.name} />
                                <button
                                    type="button"
                                    aria-label={'Remove ' + a.file.name}
                                    onClick={() =>
                                        setData(
                                            'images',
                                            idea.images.filter(
                                                (_, n) => n !== i,
                                            ),
                                        )
                                    }
                                >
                                    <X size={14} />
                                </button>
                            </li>
                        ))}
                        {room > 0 && (
                            <li className="create-drop" data-over={over || undefined}>
                                <label>
                                    <ImagePlus size={20} aria-hidden="true" />
                                    <span>Add pictures</span>
                                    <small>
                                        Up to {limits.images}, {limits.image_mb}{' '}
                                        MB each
                                    </small>
                                    <input
                                        ref={picker}
                                        type="file"
                                        name="images"
                                        multiple
                                        accept="image/png,image/jpeg,image/webp"
                                        onDragEnter={() => setOver(true)}
                                        onDragLeave={() => setOver(false)}
                                        onDrop={() => setOver(false)}
                                        onChange={(e) => add(e.target.files)}
                                    />
                                </label>
                            </li>
                        )}
                    </ul>
                    {(refused || problem('images')) && (
                        <p role="alert">{refused || problem('images')}</p>
                    )}
                    <div className="create-links">
                        {idea.links.map((link, i) => (
                            <div key={i}>
                                <input
                                    type="url"
                                    name="links"
                                    maxLength={500}
                                    aria-label={`Video or page link ${i + 1}`}
                                    placeholder="https:// video or page link"
                                    value={link}
                                    onChange={(e) =>
                                        setData(
                                            'links',
                                            idea.links.map((l, n) =>
                                                n === i ? e.target.value : l,
                                            ),
                                        )
                                    }
                                />
                                {idea.links.length > 1 && (
                                    <button
                                        type="button"
                                        className="create-icon"
                                        aria-label={`Remove link ${i + 1}`}
                                        onClick={() =>
                                            setData(
                                                'links',
                                                idea.links.filter(
                                                    (_, n) => n !== i,
                                                ),
                                            )
                                        }
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                )}
                            </div>
                        ))}
                        {idea.links.length < limits.links && (
                            <button
                                type="button"
                                className="create-button"
                                onClick={() =>
                                    setData('links', [...idea.links, ''])
                                }
                            >
                                <Plus size={15} aria-hidden="true" />
                                Add a link
                            </button>
                        )}
                    </div>
                    {problem('links') && <p role="alert">{problem('links')}</p>}
                </fieldset>
            </div>
            <div className="create-side">
                <section className="create-writers" aria-labelledby="writer">
                    <h2 id="writer">Who writes it</h2>
                    <small>Used in every step. You can change it at any time.</small>
                    {kinds.map(([kind, name]) => {
                        const list = writers.filter((w) => w.kind === kind)
                        return (
                            <fieldset key={kind}>
                                <legend>{name}</legend>
                                {list.map((w) => (
                                    <div
                                        className="create-writer"
                                        key={w.id}
                                        data-off={!w.ready || undefined}
                                    >
                                        <label>
                                            <input
                                                type="radio"
                                                name="writer"
                                                value={w.id}
                                                checked={idea.writer === w.id}
                                                disabled={!w.ready}
                                                onChange={() => pick(w)}
                                            />
                                            <span>
                                                {w.name}
                                                {w.reason && (
                                                    <small>{w.reason}</small>
                                                )}
                                            </span>
                                        </label>
                                        {!w.ready && !/server/.test(w.reason ?? '') && (
                                            <Link
                                                href={
                                                    pagePaths[
                                                        setting(w.reason)
                                                            ? 'Settings'
                                                            : 'AI providers'
                                                    ]
                                                }
                                                aria-label={
                                                    (setting(w.reason)
                                                        ? 'Open Settings for '
                                                        : 'Set up ') + w.name
                                                }
                                            >
                                                {setting(w.reason)
                                                    ? 'Settings'
                                                    : 'Set up'}
                                            </Link>
                                        )}
                                        {idea.writer === w.id &&
                                            w.ready &&
                                            w.models.length > 0 && (
                                                <select
                                                    name="model"
                                                    aria-label={
                                                        w.name + ' model'
                                                    }
                                                    value={idea.model}
                                                    onChange={(e) =>
                                                        pick(w, e.target.value)
                                                    }
                                                >
                                                    {w.models.map((m) => (
                                                        <option
                                                            key={m.id}
                                                            value={m.id}
                                                        >
                                                            {m.name}
                                                        </option>
                                                    ))}
                                                </select>
                                            )}
                                    </div>
                                ))}
                                {list.length === 0 && (
                                    <small>None saved yet.</small>
                                )}
                            </fieldset>
                        )
                    })}
                    <Link href={pagePaths['AI providers']}>
                        Manage AI providers
                    </Link>
                    {writer &&
                        !writer.vision &&
                        writer.kind !== 'manual' &&
                        kept.length + added.length > 0 && (
                            <small>
                                {writer.name} cannot see pictures. Describe them
                                above.
                            </small>
                        )}
                    {(problem('writer') || problem('model')) && (
                        <p role="alert">
                            {problem('writer') ?? problem('model')}
                        </p>
                    )}
                </section>
                {other && <Problem>{other}</Problem>}
                <button
                    className="primary create-go"
                    disabled={form.processing || working || !writer?.ready || !idea.template}
                >
                    {form.processing
                        ? 'Saving…'
                        : writer?.kind === 'manual'
                          ? 'Get the prompt'
                          : film?.plan
                            ? 'Write a new draft'
                            : 'Research and write the draft'}
                    <ArrowRight size={17} aria-hidden="true" />
                </button>
                {working && (
                    <small>
                        This video is being worked on. Wait for it to finish, or
                        cancel it.
                    </small>
                )}
                {film?.plan && !working && (
                    <small>
                        A new draft replaces the current script and storyboard.
                    </small>
                )}
            </div>
        </form>
    )
}
