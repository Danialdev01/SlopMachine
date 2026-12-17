// Transport contracts for App\Services\Templates\Library and Families. Keep in step with the server.
export const views = [
    ['all', 'All templates'],
    ['not_refined', 'Not refined'],
    ['refining', 'Refining'],
    ['ready', 'Ready'],
    ['scheduled', 'Scheduled'],
    ['archived', 'Archived'],
] as const
export type View = (typeof views)[number][0]
export type Style = 'faceless' | 'flat_cartoon' | 'generative'
export const styles: Record<Style, string> = {
    faceless: 'Faceless explainer',
    flat_cartoon: 'Flat cartoon',
    generative: 'Generative motion',
}
export const languages = { en: 'English', ms: 'Bahasa Melayu' } as const

export type TemplateAction = {
    key: 'refine' | 'resume' | 'compare' | 'generate' | 'schedule' | 'duplicate' | 'archive' | 'restore'
    label: string
    href?: string
    enabled: boolean
    reason: string | null
}
type Revision = { id: string; version: number; status: string }
export type FamilyCard = {
    id: string
    name: string
    revoked: boolean
    versions: number
    views: View[]
    actions: TemplateAction[]
    // Present only for a revoked family's minimal record.
    revoked_at?: string | null
    notice?: string
    // Present for accessible families.
    archived?: boolean
    stage?: string
    working?: Revision
    approved?: { id: string; version: number } | null
    style?: Style | null
    language?: keyof typeof languages | null
    duration_ms?: [number, number] | null
    cover?: string | null
    held?: boolean
    rights?: { current: boolean; expires_on: string | null }
    metrics?: {
        generated: number
        destinations: number
        next_run: string | null
        performance: number | null
    }
}
export type Version = {
    id: string
    version: number
    origin: 'analysis' | 'restore' | 'duplicate' | 'refinement'
    based_on_id: string | null
    status: string
    created_at: string
    digest: string | null
    working: boolean
    approved: boolean
}
export type FamilyDetail = {
    family: {
        id: string
        name: string
        stage: string
        working_id: string
        approved_id: string | null
        lock_version: number
        archived_at: string | null
        duplicated_from_id: string | null
    }
    versions: Version[]
    selected: string
    spec: Record<string, unknown> | null
    diff: {
        from: { id: string; version: number }
        to: { id: string; version: number }
        changes: { path: string; before: unknown; after: unknown }[]
        beats: { added: string[]; removed: string[] }
    } | null
}
export type TemplateLibraryData = {
    filters: { view: View; q: string; style: Style | ''; language: '' | 'en' | 'ms' }
    counts: Record<View, number>
    total: number
    families: FamilyCard[]
    detail: FamilyDetail | null
    editor: boolean
}
