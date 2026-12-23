// The film.v1 plan and the Create page contract. See contracts/film/README.md.
export type Actor = {
    id: string;
    at: [number, number];
    facing: string;
    mood: string;
    action: string;
    held: string;
};
export type Shot = {
    beat: string;
    /** "narrator" or a cast id. */
    speaker?: string;
    line: string;
    direction: string;
    visual: string;
    set: string;
    time: string;
    light: string;
    camera: { framing: string; move: string; focus: string };
    actors: Actor[];
    props: {
        kind: string;
        at: [number, number];
        scale: number;
        turn: number;
        color: string;
        motion: string;
        text: string;
    }[];
    effect: string;
    sound: string;
};
export type Cast = {
    id: string;
    name: string;
    role: string;
    description?: string;
    outfit: string;
    coat: string;
    trousers: string;
    accent: string;
    hat: string;
    hat_color: string;
    head: string;
    build: string;
    facial_hair: string;
    hair: string;
    hair_color: string;
    glasses: boolean;
};
/** A note on one place, time and light the shots use. */
export type SetNote = {
    set: string;
    time: string;
    light: string;
    description: string;
};
export type FilmPlan = {
    schema: string;
    language: string;
    title: string;
    titles: string[];
    story: string;
    idea: {
        summary: string;
        mechanism: string;
        looks_wrong: string;
        imagined: boolean;
        facts: { text: string; source: string }[];
        invented: string[];
        unverified: string[];
    };
    hooks: { formula: string; text: string }[];
    hook: number;
    caption: string;
    hashtags: string[];
    cast: Cast[];
    objects: { id: string; name: string }[];
    sets?: SetNote[];
    shots: Shot[];
    /** Orbital only: the words on the film's screens. */
    words?: OrbitalWords;
};
/** The words on Orbital's screens. "|" breaks a label onto two lines. */
export type OrbitalWords = {
    hook: string[];
    questions: string[];
    win: string[];
    action: string;
    keyword: string;
};
export const isOrbital = (plan: FilmPlan | null | undefined): boolean =>
    plan?.schema === "orbital.v1";
/** Orbital's fixed beats: seconds, what the screens show, and the longest spoken line that fits. */
export const orbitalBeats = [
    { name: "Hook", from: 0, to: 2.52, chars: 35, shows: "Five TVs fly in, one word each" },
    { name: "Questions", from: 2.52, to: 5.1, chars: 36, shows: "Three satellites ask, the fourth answers" },
    { name: "Astronaut", from: 5.1, to: 10.5, chars: 80, shows: "The big claim, then three tools" },
    { name: "Keyword", from: 10.5, to: 12.7, chars: 30, shows: "Four TVs spell the keyword" },
] as const;
/** Orbital's fixed cast on the design sheet. */
export const orbitalCast: Record<string, string> = {
    tvs: "The five TVs",
    relay: "Satellite relay",
    astronaut: "Astronaut and tools",
    finale: "Four TVs and keyword",
};
export const ORBITAL_LABEL = 14;
export const steps = [
    "idea",
    "draft",
    "preview",
    "generate",
    "publish",
] as const;
export type Step = (typeof steps)[number];
/** One kind of change the AI can make. Each step has its own. */
export type Task = "idea" | "script" | "look" | "voice" | "voices" | "post";
export const taskStep: Record<Task, Step> = {
    idea: "idea",
    script: "draft",
    look: "preview",
    voice: "draft",
    voices: "draft",
    post: "publish",
};
/** The three parts of Research and draft. */
export const parts = ["script", "cast", "voices"] as const;
export type Part = (typeof parts)[number];
export const partNames: Record<Part, string> = {
    script: "Script and research",
    cast: "Cast and sets",
    voices: "Voices",
};
/** The part of Research and draft a job belongs to, if any. */
export const jobPart = (job: Job | null): Part | null =>
    !job
        ? null
        : job.kind === "designs" || (job.task === "look" && job.target)
          ? "cast"
          : job.task === "voices" || job.task === "voice"
            ? "voices"
            : job.kind === "draft" || job.task === "script"
              ? "script"
              : null;
/** A character, set or object one AI change is limited to. */
export type Target = { kind: "cast" | "set" | "object"; id: string };
/** What a running job reports. Older jobs only have done, total and step. */
export type JobProgress = {
    step_started?: number | null;
    done: number;
    total: number;
    step: string;
    index?: number;
    steps?: number;
    percent?: number;
    detail?: string;
    /** The step's share is estimated from earlier runs: the page plays it forward. */
    estimate?: {
        since: number;
        seconds: number;
        from: number;
        to: number;
    } | null;
};
export type Job = {
    id: string;
    kind: "draft" | "preview" | "designs" | "video" | "ask";
    /** What the AI was asked for. Only on `ask` jobs. */
    task: Task | null;
    target: Target | null;
    /** The owner's own idea, before the AI improved it. */
    before: {
        title: string;
        description: string;
        style?: string | null;
    } | null;
    state: "queued" | "running" | "succeeded" | "failed" | "cancelled";
    progress: JobProgress | null;
    error: string | null;
    /** Waiting for other work that uses the same account or the renderer. */
    behind: boolean;
    started_at: string | null;
};
export type Film = {
    id: string;
    title: string;
    description: string;
    language: "en" | "ms";
    seconds: number;
    writer: string | null;
    model: string | null;
    images: { id: string; name: string; url: string }[];
    links: string[];
    /** The furthest step that is open. */
    step: Step;
    template: string | null;
    /** explainer-video style id; null is Auto. */
    style: string | null;
    plan: FilmPlan | null;
    version: number;
    approved: number | null;
    caption_preview: boolean;
    previews: { shot: number; url: string }[];
    preview_stale: boolean;
    stale_shots: number[];
    job: Job | null;
    /** One picture per character, set and object; stale ones no longer match the plan. */
    designs: {
        kind: Target["kind"];
        id: string;
        url: string;
        stale: boolean;
    }[];
    /** Who speaks in this film: "narrator" and cast ids, with names. */
    speakers: Record<string, string>;
    /** The voice confirmed for each speaker. */
    voices: Record<
        string,
        {
            voice_id: string;
            name: string;
            model_id: string;
            source: string;
            from?: string;
        }
    >;
    /** Three voices the AI suggested per speaker. */
    voice_suggestions: Record<string, VoiceOption[]>;
    /** The AI's latest change can still be taken back. */
    undo: boolean;
    video: {
        url: string;
        download: string;
        cover: string;
        duration_ms: number;
        lufs: number | null;
        voice: string;
        stale: boolean;
    } | null;
};
export type Writer = {
    id: string;
    name: string;
    kind: "subscription" | "api" | "manual";
    models: { id: string; name: string }[];
    ready: boolean;
    reason: string | null;
    vision: boolean;
};
/** A saved video in a list. Opening it resumes at its furthest step. */
export type FilmCard = {
    id: string;
    title: string;
    step: Step;
    updated_at: string;
    busy: boolean;
    image: string | null;
};
export type CreateData = {
    film: Film | null;
    films: FilmCard[];
    writers: Writer[];
    /** The skill this brand used last; a new video starts with it. */
    lastTemplate: string | null;
    templates: {
        id: string;
        name: string;
        about: string;
        ready: boolean;
        reason: string | null;
    }[];
    voice: {
        name: string;
        /** Why ElevenLabs cannot be used now. */
        reason: string | null;
        model: string | null;
        models: { id: string; name: string }[];
    };
    vocabulary: Record<string, string[]>;
    stories: { id: string; label: string; about: string }[];
    limits: { images: number; image_mb: number; links: number };
    styles: {
        source: string;
        collections: { id: string; title: string }[];
        styles: Style[];
    };
};

export type VoiceOption = {
    voice_id: string;
    name: string;
    labels: string;
    description: string;
    reason: string;
    source: "account" | "library";
    /** A sample can be played through the studio. */
    sample: boolean;
};

/** One explainer-video style, with its preview frame. */
export type Style = {
    id: string;
    collection: string;
    title: string;
    tagline: string;
    best_for: string[];
    inspired_by: string | null;
    image: string;
};

export const stepNames: Record<Step, string> = {
    idea: "Idea",
    draft: "Research and draft",
    preview: "Preview",
    generate: "Generate",
    publish: "Publish",
};
export const active = (job: Job | null) =>
    job?.state === "queued" || job?.state === "running";
/** Vocabulary words are snake_case on the wire. */
export const human = (word: string) => {
    const text = word.replaceAll("_", " ");
    return text.charAt(0).toUpperCase() + text.slice(1);
};
export const words = (text: string) =>
    text.trim().split(/\s+/).filter(Boolean).length;
/** Narration runs at about 215 words a minute. */
export const spoken = (count: number) => Math.round((count / 215) * 60);
export const clock = (seconds: number) =>
    Math.floor(seconds / 60) +
    ":" +
    String(Math.floor(seconds % 60)).padStart(2, "0");
/** Server times may be ISO or "Y-m-d H:i:s" in UTC. */
export const moment = (time: string) =>
    new Date(
        /[zZ]|[+-]\d\d:?\d\d$/.test(time) ? time : time.replace(" ", "T") + "Z",
    ).getTime();
/** One call to /v1/films/{film}/{path}. `done` runs only when the server accepted it. */
export type Act = (
    path: string,
    body?: object,
    done?: (film: Film) => void,
    method?: "post" | "put" | "delete",
) => void;
export type StepProps = {
    data: CreateData;
    film: Film;
    act: Act;
    /** A request is on its way. */
    busy: boolean;
    go: (step: Step) => void;
    ai: Ai;
    /** Save open edits, then ask the chosen AI for one change. */
    ask: (task: Task, wish: string, shots?: number[], target?: Target) => void;
    narration: Narration;
};
/** The AI and model picked for this video. One choice, shown in every step. */
export type Ai = {
    writer: string;
    model: string;
    set: (writer: string, model: string) => void;
};
export type Narration = {
    voice: "studio" | "elevenlabs";
    model: string;
    set: (voice: "studio" | "elevenlabs", model: string) => void;
};

const tidy = (text: string) => text.trim().replace(/\s+/g, " ");
/** Whether the narration still opens with the chosen hook. */
export const opens = (plan: FilmPlan) =>
    tidy(plan.shots[0]?.line ?? "").startsWith(
        tidy(plan.hooks[plan.hook]?.text ?? ""),
    );
/** Choosing a hook puts it at the start of shot 1, in place of the one that was there. */
export function withHook(plan: FilmPlan, hook: number): FilmPlan {
    const line = tidy(plan.shots[0].line);
    const old = [plan.hook, 0, 1, 2]
        .map((i) => tidy(plan.hooks[i]?.text ?? ""))
        .find((text) => text && line.startsWith(text));
    const rest = line.slice(old?.length ?? 0).trim();
    return {
        ...plan,
        hook,
        shots: plan.shots.map((shot, i) =>
            i
                ? shot
                : {
                      ...shot,
                      line: tidy(plan.hooks[hook].text + " " + rest),
                  },
        ),
    };
}
