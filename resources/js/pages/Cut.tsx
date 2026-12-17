import { router } from '@inertiajs/react'
import { useState } from 'react'
import { useStudio } from '../context'
import type { ProjectData } from './Project'

export type CutData = {
    id: string
    attempt: number
    state: string
    defect: string | null
    repair_index: number | null
    reviewed: boolean
    master: null | {
        sha256: string
        frames: number
        fps: number
        width: number
        height: number
        audio_hz: number
        loudness_lufs: string
        freeze_warning: boolean
    }
    beats: { take: string; clip: string; caption: string; reuse: boolean }[]
}

export function Cut({
    project: p,
    review,
}: {
    project: ProjectData
    review: boolean
}) {
    const { brand, controls } = useStudio()
    const [index, setIndex] = useState(0)
    const [defect, setDefect] = useState('')
    const [checked, setChecked] = useState<string[]>([])
    const [busy, setBusy] = useState(false)
    const current = p.cuts[0]
    const ready = current?.state === 'ready'
    const scenes = p.board!.scenes
    const path = '/v1/cuts/' + current?.id
    const master = current?.master
    const working = ['queued', 'rendering'].includes(current?.state)
    const blocked = controls.work_paused || controls.spending_frozen
    function post(
        url: string,
        data: Record<string, string | string[] | boolean | number | null>,
    ) {
        setBusy(true)
        router.post(url, data, {
            preserveScroll: true,
            onFinish: () => setBusy(false),
        })
    }
    if (review) {
        if (!ready || !master)
            return (
                <p>
                    A rendered cut and rights checks are required before review.
                </p>
            )
        return (
            <>
                <div className="cut-preview">
                    <video
                        controls
                        playsInline
                        preload="metadata"
                        width={270}
                        height={480}
                        aria-label="Oyen master"
                        aria-describedby="scene-summary"
                        poster={path + '/cover.png'}
                        src={path + '/master.mp4'}
                    >
                        <track
                            kind="captions"
                            srcLang="en"
                            label="Sound cues"
                            src="/oyen.vtt"
                        />
                    </video>
                    <div>
                        <h4>Machine checks · Cut {current.attempt}</h4>
                        <p>
                            {master.width} × {master.height} · {master.frames}{' '}
                            frames at {master.fps} fps
                            <br />
                            {master.audio_hz / 1000} kHz ·{' '}
                            {master.loudness_lufs} LUFS
                            <br />
                            {master.freeze_warning
                                ? 'Inspect possible frozen frames'
                                : 'No freeze detected over 1s'}
                        </p>
                        <div className="endpoints">
                            {['First', 'Last'].map((name) => (
                                <figure key={name}>
                                    <img
                                        alt={name + ' frame'}
                                        width={90}
                                        height={160}
                                        src={
                                            path +
                                            '/' +
                                            name.toLowerCase() +
                                            '.png'
                                        }
                                    />
                                    <figcaption>{name} frame</figcaption>
                                </figure>
                            ))}
                        </div>
                        <p>
                            Original canvas animation and synthesized foley. No
                            speech.
                        </p>
                    </div>
                </div>
                <details id="scene-summary">
                    <summary>Scene summary and captions</summary>
                    {scenes.map((s, i) => (
                        <p key={s.id}>
                            {s.start_ms / 1000}–{s.end_ms / 1000}s · {s.action}{' '}
                            · {current.beats[i].caption}
                        </p>
                    ))}
                </details>
                <h4>Owner review</h4>
                {current.reviewed ? (
                    <a className="primary" href={path + '/export'} download>
                        Download reviewed MP4
                    </a>
                ) : (
                    <>
                        {p.checks.map((check) => (
                            <label key={check} className="cut-check">
                                <input
                                    type="checkbox"
                                    checked={checked.includes(check)}
                                    onChange={(e) =>
                                        setChecked(
                                            e.target.checked
                                                ? [...checked, check]
                                                : checked.filter(
                                                      (c) => c !== check,
                                                  ),
                                        )
                                    }
                                />
                                {check}
                            </label>
                        ))}
                        <button
                            className="primary"
                            disabled={
                                busy || checked.length !== p.checks.length
                            }
                            onClick={() =>
                                post(path + '/review', {
                                    checks: checked,
                                    digest: master.sha256,
                                })
                            }
                        >
                            Confirm review
                        </button>
                    </>
                )}
                <p>
                    Review allows private export only. Release requires separate
                    approval.
                </p>
            </>
        )
    }
    return (
        <>
            {working ? (
                <>
                    <p>
                        Cut {current.attempt} · {current.state}. Check the
                        renders queue for progress.
                    </p>
                    <button className="link" onClick={() => router.reload()}>
                        Refresh render
                    </button>
                </>
            ) : (
                <>
                    {!current && (
                        <p>
                            No rights-cleared takes have been selected. This
                            preview uses the original Oyen canvas and
                            synthesized foley.
                        </p>
                    )}
                    {current?.state === 'failed' && (
                        <p role="alert">
                            Rendering stopped. No partial export is available.
                        </p>
                    )}
                    {ready && (
                        <>
                            <h4>
                                Cut {current.attempt} · Select a scene to
                                inspect
                            </h4>
                            {current.defect && (
                                <p>
                                    Repaired scene{' '}
                                    {(current.repair_index ?? 0) + 1} ·{' '}
                                    {current.defect}
                                </p>
                            )}
                            <label>
                                Scene
                                <select
                                    value={index}
                                    onChange={(e) => {
                                        setIndex(Number(e.target.value))
                                        setDefect('')
                                    }}
                                >
                                    {scenes.map((s, i) => (
                                        <option key={s.id} value={i}>
                                            {i + 1} · {s.action}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <div className="take-grid">
                                {p.cuts
                                    .filter((c) => c.master)
                                    .map((c) => (
                                        <figure key={c.id}>
                                            <video
                                                controls
                                                playsInline
                                                width={180}
                                                height={320}
                                                preload="metadata"
                                                aria-label={
                                                    'Cut ' +
                                                    c.attempt +
                                                    ' scene ' +
                                                    (index + 1)
                                                }
                                                src={
                                                    '/v1/cuts/' +
                                                    c.id +
                                                    '/' +
                                                    c.beats[index].clip
                                                }
                                            />
                                            <figcaption>
                                                Cut {c.attempt} ·{' '}
                                                {c.id === current.id
                                                    ? 'Selected'
                                                    : 'Previous'}
                                                {c.beats[index].reuse
                                                    ? ' · Reused'
                                                    : ''}
                                            </figcaption>
                                        </figure>
                                    ))}
                            </div>
                        </>
                    )}
                    {current?.attempt >= 2 ? (
                        <p>
                            Attempt limit reached. Both attempts are retained.
                        </p>
                    ) : (
                        <>
                            <h4>Production quote · RM 0.00</h4>
                            <p>
                                Local fixture · {scenes.length} scenes · 12
                                seconds. No billable increments. One free repair
                                is included per script. No release permission.
                            </p>
                            {ready && (
                                <label>
                                    Scene defect
                                    <input
                                        name="defect"
                                        maxLength={500}
                                        value={defect}
                                        onChange={(e) =>
                                            setDefect(e.target.value)
                                        }
                                    />
                                </label>
                            )}
                            {blocked && (
                                <p>
                                    Resume work and unfreeze spending before
                                    rendering.
                                </p>
                            )}
                            <button
                                className="primary"
                                disabled={
                                    busy || blocked || (ready && !defect.trim())
                                }
                                onClick={() =>
                                    post('/v1/projects/' + p.id + '/cuts', {
                                        brand_id: brand.id,
                                        script_id: p.scripts[0].id,
                                        previous_id: current?.id ?? null,
                                        repair_index: ready ? index : null,
                                        defect: ready ? defect : null,
                                        authorize: true,
                                        budget_limit_minor: 0,
                                    })
                                }
                            >
                                {busy
                                    ? 'Submitting…'
                                    : ready
                                      ? 'Regenerate this scene'
                                      : 'Authorize free render'}
                            </button>
                        </>
                    )}
                </>
            )}
        </>
    )
}
