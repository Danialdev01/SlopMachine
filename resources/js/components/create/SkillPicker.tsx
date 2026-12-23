import { Box, Orbit, Shapes } from 'lucide-react'
import type { CreateData } from './types'

const icons: Record<string, typeof Box> = { animated_3d: Box, explainer: Shapes, orbital: Orbit }
/** What each skill makes, in one line under its name. */
const facts: Record<string, string> = {
    explainer: 'Any length · 132 styles',
    animated_3d: 'Any length · your own cast',
    orbital: '12.7 s · fixed film',
}
/** Explainer first: the one most videos use. */
const order = ['explainer', 'animated_3d', 'orbital']

/** The skill a video is made with, chosen before the draft. */
export function SkillPicker({
    templates,
    value,
    change,
    error,
}: {
    templates: CreateData['templates']
    value: string | null
    change: (id: string) => void
    error?: string
}) {
    const sorted = [...templates].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
    return (
        <fieldset className="create-skills">
            <legend>
                <h3>Skill</h3>
                <small>How the video is made. Pick the one that fits this idea.</small>
            </legend>
            <div className="create-skill-list">
                {sorted.map((t) => {
                    const Icon = icons[t.id] ?? Box
                    return (
                        <label key={t.id} className="create-skill" data-off={!t.ready || undefined}>
                            <input
                                type="radio"
                                name="template"
                                value={t.id}
                                checked={value === t.id}
                                disabled={!t.ready}
                                onChange={() => change(t.id)}
                            />
                            <span className="create-skill-icon" aria-hidden="true">
                                <Icon size={20} strokeWidth={1.75} />
                            </span>
                            <strong>{t.name}</strong>
                            <em>{facts[t.id]}</em>
                            <small>{t.ready ? t.about : t.reason}</small>
                        </label>
                    )
                })}
            </div>
            {error && <p role="alert">{error}</p>}
        </fieldset>
    )
}
