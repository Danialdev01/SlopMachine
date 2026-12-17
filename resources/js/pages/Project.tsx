import { Cut, type CutData } from './Cut'
import { Delivery, type DeliveryData } from './Delivery'
import { router, useForm } from '@inertiajs/react'
import { useState } from 'react'
import { Check, LockKeyhole } from 'lucide-react'
import { useStudio } from '../context'

type Hook = { id: string; text: string; duration_ms: number }
export type ProjectData = {
    id: string
    revision: number
    premise: string
    template: string
    template_version: number
    aspect_ratio: string
    locale: string
    audio: string
    duration_ms: number
    source_revision: number
    brief: null | {
        id: string
        hooks: Hook[]
        ending: string
        premise: {
            selected: string
            options: {
                id: string
                premise: string
                conflict: string
                payoff: string
            }[]
        }
    }
    run: null | { state: string; reason: string | null }
    cuts: CutData[]
    checks: string[]
    scripts: {
        id: string
        version: number
        hook_id: string
        hook_text: string
        reason: string
        brief_id: string
    }[]
    board: null | {
        scenes: {
            id: string
            start_ms: number
            end_ms: number
            action: string
            camera: string
            lighting: string
            sound: string
        }[]
    }
}
function Script({ project: p }: { project: ProjectData }) {
    const { brand } = useStudio()
    const brief = p.brief!
    const last = p.scripts.find((s) => s.brief_id === brief.id)
    const form = useForm({
        brand_id: brand.id,
        revision: p.revision,
        brief_id: brief.id,
        hook_id: last?.hook_id ?? '',
        hook_text: last?.hook_text ?? '',
        reason: '',
    })
    return (
        <>
            <form
                aria-label="Edit script"
                method="post"
                action={`/v1/projects/${p.id}/scripts`}
                onSubmit={(e) => {
                    e.preventDefault()
                    form.post(e.currentTarget.action, { preserveScroll: true })
                }}
            >
                <fieldset>
                    <legend>Choose an opening</legend>
                    {brief.hooks.map((h) => (
                        <label className="hook-option" key={h.id}>
                            <input
                                type="radio"
                                name="hook_id"
                                value={h.id}
                                required
                                checked={form.data.hook_id === h.id}
                                onChange={() =>
                                    form.setData({
                                        ...form.data,
                                        hook_id: h.id,
                                        hook_text: h.text,
                                    })
                                }
                            />
                            <span>{h.text}</span>
                            <small>{h.duration_ms / 1000}s</small>
                        </label>
                    ))}
                </fieldset>
                <label>
                    Opening line
                    <input
                        name="hook_text"
                        required
                        maxLength={200}
                        disabled={!form.data.hook_id}
                        value={form.data.hook_text}
                        onChange={(e) =>
                            form.setData('hook_text', e.target.value)
                        }
                    />
                </label>
                <label>
                    Reason for this edit
                    <input
                        name="reason"
                        placeholder="What makes this opening stronger?"
                        required
                        maxLength={500}
                        value={form.data.reason}
                        onChange={(e) => form.setData('reason', e.target.value)}
                    />
                </label>
                <p>
                    <strong>Ending</strong> · {brief.ending}
                </p>
                <button
                    className="primary"
                    disabled={
                        form.processing ||
                        !form.data.reason.trim() ||
                        !form.data.hook_text.trim()
                    }
                >
                    Save script version
                </button>
            </form>
            {p.scripts.length > 0 && (
                <section aria-label="Version history">
                    <h3>Version history</h3>
                    {p.scripts.map((s) => (
                        <div key={s.version} className="history-entry">
                            <strong>
                                v{s.version} · {s.hook_text}
                            </strong>
                            <p>{s.reason}</p>
                        </div>
                    ))}
                </section>
            )}
        </>
    )
}

const stages = ['Brief', 'Script', 'Storyboard', 'Assets', 'Review', 'Delivery']

export function Project({
    project: p,
    delivery,
}: {
    project: ProjectData
    delivery: DeliveryData | null
}) {
    const { brand, controls } = useStudio()
    const [stage, select] = useState(() =>
        Math.max(
            0,
            stages.findIndex(
                (s) =>
                    s.toLowerCase() ===
                    new URLSearchParams(window.location.search).get('stage'),
            ),
        ),
    )
    const [busy, setBusy] = useState(false)
    const selected = p.brief?.premise.options.find(
        (o) => o.id === p.brief?.premise.selected,
    )
    const waiting =
        p.run &&
        ['queued', 'running', 'waiting', 'pending'].includes(p.run.state)
    const done = [
        !!p.brief,
        !!p.scripts.length,
        !!p.board,
        p.cuts[0]?.state === 'ready',
        !!p.cuts[0]?.reviewed,
        !!delivery?.publications.some((r) =>
            ['confirmed', 'restricted'].includes(r.state),
        ),
    ]
    const blockers = [
        '',
        !p.brief ? 'Generate the fixture brief first.' : '',
        !p.board ? 'Save a script version to create the storyboard.' : '',
        p.board ? '' : 'Create a storyboard before selecting takes.',
        p.cuts[0]?.state === 'ready'
            ? ''
            : 'A rendered cut and rights checks are required before review.',
        p.cuts[0]?.reviewed || delivery?.publications.length
            ? ''
            : 'Review the current cut before packaging a release.',
    ]
    return (
        <article className="project">
            <button className="link" onClick={() => router.get('/videos')}>
                ← All videos
            </button>
            <h2>{p.premise}</h2>
            <p>
                {p.template} · {p.duration_ms / 1000}s · {p.aspect_ratio} ·{' '}
                {p.locale} · Draft v{p.source_revision}
            </p>
            <div className="project-grid">
                <div
                    className="stages"
                    role="group"
                    aria-label="Project stages"
                >
                    {stages.map((name, i) => (
                        <button
                            key={name}
                            aria-current={stage === i ? 'step' : undefined}
                            onClick={() => select(i)}
                        >
                            <span>0{i + 1}</span>
                            {name}
                            {done[i] ? (
                                <Check size={16} aria-label="Ready" />
                            ) : blockers[i] ? (
                                <LockKeyhole size={14} aria-label="Blocked" />
                            ) : null}
                        </button>
                    ))}
                </div>
                <section className="panel stage-content">
                    <div className="spread">
                        <h3>{stages[stage]}</h3>
                        <small>
                            {stage === 5
                                ? delivery?.simulated
                                    ? 'Simulated YouTube · No network'
                                    : 'YouTube'
                                : 'Oyen fixture · Free'}
                        </small>
                    </div>
                    {blockers[stage] ? (
                        <p>{blockers[stage]}</p>
                    ) : stage === 0 ? (
                        <>
                            <p>
                                Simulated output uses the Oyen story for every
                                draft. No media will be purchased or published.
                            </p>
                            {selected ? (
                                <>
                                    <h3>{selected.premise}</h3>
                                    <p>
                                        {selected.conflict}. {selected.payoff}.
                                    </p>
                                    <button
                                        className="primary"
                                        onClick={() => select(1)}
                                    >
                                        Choose a hook
                                    </button>
                                </>
                            ) : waiting ? (
                                <>
                                    <p>
                                        {p.run?.state} ·{' '}
                                        {p.run?.reason ??
                                            'Waiting for the studio worker'}
                                    </p>
                                    <button onClick={() => router.reload()}>
                                        Refresh status
                                    </button>
                                </>
                            ) : (
                                <>
                                    {(controls.spending_frozen ||
                                        controls.work_paused) && (
                                        <p>
                                            Resume work and unfreeze spending to
                                            start a project run.
                                        </p>
                                    )}
                                    {p.run && (
                                        <p>
                                            Last run · {p.run.state}{' '}
                                            {p.run.reason}
                                        </p>
                                    )}
                                    <button
                                        className="primary"
                                        disabled={
                                            busy ||
                                            controls.spending_frozen ||
                                            controls.work_paused
                                        }
                                        onClick={() => {
                                            setBusy(true)
                                            router.post(
                                                `/v1/projects/${p.id}/runs`,
                                                {
                                                    brand_id: brand.id,
                                                    revision: p.revision,
                                                    template_version:
                                                        p.template_version,
                                                    budget_limit_minor: 0,
                                                    request_key:
                                                        crypto.randomUUID(),
                                                },
                                                {
                                                    onFinish: () =>
                                                        setBusy(false),
                                                },
                                            )
                                        }}
                                    >
                                        Generate fixture brief
                                    </button>
                                </>
                            )}
                        </>
                    ) : stage === 1 ? (
                        <Script key={p.revision} project={p} />
                    ) : stage === 5 && delivery ? (
                        <Delivery project={p} delivery={delivery} />
                    ) : stage >= 3 ? (
                        <Cut
                            key={String(stage) + p.cuts[0]?.id}
                            project={p}
                            review={stage === 4}
                        />
                    ) : (
                        p.board?.scenes.map((s) => (
                            <div className="history-entry" key={s.id}>
                                <small>
                                    {s.start_ms / 1000}–{s.end_ms / 1000}s
                                </small>
                                <h4>{s.action}</h4>
                                <p>
                                    {s.camera} · {s.lighting} · {s.sound}
                                </p>
                            </div>
                        ))
                    )}
                </section>
            </div>
        </article>
    )
}
