// The film.v1 plan and the Create page contract. See contracts/film/README.md.
export type Actor = {
    id: string
    at: [number, number]
    facing: string
    mood: string
    action: string
    held: string
}
export type Shot = {
    beat: string
    line: string
    direction: string
    visual: string
    set: string
    time: string
    light: string
    camera: { framing: string; move: string; focus: string }
    actors: Actor[]
    props: {
        kind: string
        at: [number, number]
        scale: number
        turn: number
        color: string
        motion: string
        text: string
    }[]
    effect: string
    sound: string
}
export type Cast = {
    id: string
    name: string
    role: string
    outfit: string
    coat: string
    hat: string
} & Record<string, unknown>
export type FilmPlan = {
    schema: string
    language: string
    title: string
    titles: string[]
    story: string
    idea: {
        summary: string
        mechanism: string
        looks_wrong: string
        imagined: boolean
        facts: { text: string; source: string }[]
        invented: string[]
        unverified: string[]
    }
    hooks: { formula: string; text: string }[]
    hook: number
    caption: string
    hashtags: string[]
    cast: Cast[]
    objects: { id: string; name: string }[]
    shots: Shot[]
}
export const steps = ['idea', 'draft', 'preview', 'generate', 'publish'] as const
export type Step = (typeof steps)[number]
/** One kind of change the AI can make. Each step has its own. */
export type Task = 'idea' | 'script' | 'look' | 'voice' | 'post'
export const taskStep: Record<Task, Step> = {
    idea: 'idea',
    script: 'draft',
    look: 'preview',
    voice: 'generate',
    post: 'publish',
}
export type Job = {
    id: string
    kind: 'draft' | 'preview' | 'video' | 'ask'
    /** What the AI was asked for. Only on `ask` jobs. */
    task: Task | null
    /** The owner's own idea, before the AI improved it. */
    before: { title: string; description: string } | null
    state: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'
    progress: { done: number; total: number; step: string } | null
    error: string | null
    /** Waiting for other work that uses the same account or the renderer. */
    behind: boolean
    started_at: string | null
}
export type Film = {
    id: string
    title: string
    description: string
    language: 'en' | 'ms'
    seconds: number
    writer: string | null
    model: string | null
    images: { id: string; name: string; url: string }[]
    links: string[]
    /** The furthest step that is open. */
    step: Step
    template: string | null
    plan: FilmPlan | null
    version: number
    approved: number | null
    previews: { shot: number; url: string }[]
    preview_stale: boolean
    stale_shots: number[]
    job: Job | null
    /** The AI's latest change can still be taken back. */
    undo: boolean
    video: {
        url: string
        download: string
        cover: string
        duration_ms: number
        lufs: number | null
        voice: string
        stale: boolean
    } | null
}
export type Writer = {
    id: string
    name: string
    kind: 'subscription' | 'api' | 'manual'
    models: { id: string; name: string }[]
    ready: boolean
    reason: string | null
    vision: boolean
}
/** A saved video in a list. Opening it resumes at its furthest step. */
export type FilmCard = {
    id: string
    title: string
    step: Step
    updated_at: string
    busy: boolean
    image: string | null
}
export type CreateData = {
    film: Film | null
    films: FilmCard[]
    writers: Writer[]
    templates: {
        id: string
        name: string
        about: string
        ready: boolean
        reason: string | null
    }[]
    voice: {
        name: string
        /** Why ElevenLabs cannot be used now. */
        reason: string | null
        model: string | null
        models: { id: string; name: string }[]
    }
    vocabulary: Record<string, string[]>
    stories: { id: string; label: string; about: string }[]
    limits: { images: number; image_mb: number; links: number }
}

export const stepNames: Record<Step, string> = {
    idea: 'Idea',
    draft: 'Research and draft',
    preview: 'Preview',
    generate: 'Generate',
    publish: 'Publish',
}
export const active = (job: Job | null) =>
    job?.state === 'queued' || job?.state === 'running'
/** Vocabulary words are snake_case on the wire. */
export const human = (word: string) => {
    const text = word.replaceAll('_', ' ')
    return text.charAt(0).toUpperCase() + text.slice(1)
}
export const words = (text: string) =>
    text.trim().split(/\s+/).filter(Boolean).length
/** Narration runs at about 215 words a minute. */
export const spoken = (count: number) => Math.round((count / 215) * 60)
export const clock = (seconds: number) =>
    Math.floor(seconds / 60) +
    ':' +
    String(Math.floor(seconds % 60)).padStart(2, '0')
/** Server times may be ISO or "Y-m-d H:i:s" in UTC. */
export const moment = (time: string) =>
    new Date(
        /[zZ]|[+-]\d\d:?\d\d$/.test(time) ? time : time.replace(' ', 'T') + 'Z',
    ).getTime()
/** One call to /v1/films/{film}/{path}. `done` runs only when the server accepted it. */
export type Act = (
    path: string,
    body?: object,
    done?: (film: Film) => void,
    method?: 'post' | 'put' | 'delete',
) => void
export type StepProps = {
    data: CreateData
    film: Film
    act: Act
    /** A request is on its way. */
    busy: boolean
    go: (step: Step) => void
    ai: Ai
    /** Save open edits, then ask the chosen AI for one change. */
    ask: (task: Task, wish: string, shots?: number[]) => void
    narration: Narration
}
/** The AI and model picked for this video. One choice, shown in every step. */
export type Ai = {
    writer: string
    model: string
    set: (writer: string, model: string) => void
}
export type Narration = {
    voice: 'studio' | 'elevenlabs'
    model: string
    set: (voice: 'studio' | 'elevenlabs', model: string) => void
}

const tidy = (text: string) => text.trim().replace(/\s+/g, ' ')
/** Whether the narration still opens with the chosen hook. */
export const opens = (plan: FilmPlan) =>
    tidy(plan.shots[0]?.line ?? '').startsWith(
        tidy(plan.hooks[plan.hook]?.text ?? ''),
    )
/** Choosing a hook puts it at the start of shot 1, in place of the one that was there. */
export function withHook(plan: FilmPlan, hook: number): FilmPlan {
    const line = tidy(plan.shots[0].line)
    const old = [plan.hook, 0, 1, 2]
        .map((i) => tidy(plan.hooks[i]?.text ?? ''))
        .find((text) => text && line.startsWith(text))
    const rest = line.slice(old?.length ?? 0).trim()
    return {
        ...plan,
        hook,
        shots: plan.shots.map((shot, i) =>
            i
                ? shot
                : {
                      ...shot,
                      line: tidy(plan.hooks[hook].text + ' ' + rest),
                  },
        ),
    }
}
