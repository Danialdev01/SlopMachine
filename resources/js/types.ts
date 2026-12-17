// Transport contracts shared with StudioController::index. Keep in step with the server.
export const pages = [
    'Overview',
    'Analytics',
    'Videos',
    'Calendar',
    'Templates',
    'Research',
    'Accounts',
    'AI providers',
    'Settings',
] as const
/** Create has no sidebar entry: the header's New video button opens it. */
export type Page = (typeof pages)[number] | 'Create'

export type Draft = {
    id: number
    title: string
    format: string
    platform: string
    created_at: string
    revision: number
    archived_at: string | null
}
/** A saved draft, or a client-side example card (no id, never sent to the server). */
export type Item = Pick<Draft, 'title' | 'format' | 'platform'> &
    Partial<Pick<Draft, 'revision' | 'archived_at'>> & {
        image?: number
        duration?: string
        views?: string
        time?: string
        id?: number
    }
export type Brand = {
    id: string
    name: string
    locale: string
    timezone: string
    market: string
}
export type Pagination = { page: number; last: number; total: number }
/** A dashboard figure. value null means no authorized source: show Unknown. */
export type Figure = {
    key: string
    label: string
    value: number | null
    source: string
    refreshed_at: string | null
}
export type Check = {
    id: string
    state: string
    trace_id: string
    created_at: string
    updated_at: string
}
export type Money = {
    currency: string
    reserved_minor: number
    settled_minor: number
    remaining_minor: number | null
}
export type Run = {
    id: string
    state: string
    revision: number
    trace_id: string
    created_at: string
    reason: string | null
    model: string | null
    simulated: boolean
    attempt_bound_minor: number | null
    stage: string
    stage_state: string
    stages: { node: string; state: string }[]
    attempt: number
    wait_reason: string | null
    money: Money
    latest_event: { action: string; result: string; created_at: string } | null
    next_action: string
    brief: { id: string; state: string; error: { code: string } | null } | null
}
export type BriefRecord = {
    id: string
    run_id: string | null
    origin: string
    state: string
    error: { code: string; field: string } | null
    created_at: string
}
export type Controls = {
    paid_enabled: boolean
    spending_frozen: boolean
    work_paused: boolean
}
export type Budget = {
    currency: string
    revision: number
    frozen: boolean
    cap_minor: number
    settled_minor: number
    reserved_minor: number
    remaining_minor: number
}
export type StudioProps = {
    currentPage: Page
    /** Only on the Create page. */
    create: import('./components/create/types').CreateData | null
    pagePaths: Record<Page, string>
    subscriptionPrompt?: string | null
    serviceOptions?: { voice_models: Record<string, string> } | null
    connectionsList?: {
        id: string
        platform: string
        label: string
        connected?: boolean
        // PLAN2-08 clone analysis readiness for this exact profile.
        planner?: {
            code: string
            label: string
            remedy: string
            reset_at: string | null
            checked_at: string | null
            runnable: boolean
            capabilities: { text?: boolean; vision?: boolean }
        }
    }[]
    research: import('./pages/Research').ResearchData|null
    // PLAN2-09 template library (StudioController::index → Templates\Library).
    templates?: import('./components/templates/types').TemplateLibraryData | null
    project: import('./pages/Project').ProjectData | null
    delivery: import('./pages/Delivery').DeliveryData | null
    analytics: import('./pages/Analytics').AnalyticsData | null
    projects: { id: string; premise: string; revision: number }[]
    user: { name: string; email: string }
    brands: Brand[]
    brand: Brand
    claimCount: number
    drafts: Draft[]
    /** New video work. Only on Overview and the first page of Videos. */
    films: import('./components/create/types').FilmCard[]
    pagination: Pagination
    formats: string[]
    platforms: string[]
    figures: Figure[]
    checks: Check[]
    outboundPaused: boolean
    runs: Run[]
    briefs: BriefRecord[]
    controls: Controls
    budget: Budget | null
}
