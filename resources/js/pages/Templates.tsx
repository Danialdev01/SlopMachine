import { TemplateStudio } from './TemplateStudio'
import { Link, router } from '@inertiajs/react'
import { Copy, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { TemplateCards } from '../Cards'
import { FamilyDetail } from '../components/templates/FamilyDetail'
import { TemplateCard } from '../components/templates/TemplateCard'
import {
    languages,
    styles,
    views,
    type FamilyCard,
    type TemplateAction,
    type TemplateLibraryData,
    type View,
} from '../components/templates/types'
import { useFamilyActions } from '../components/templates/useFamilyActions'
import { useStudio } from '../context'
import '../../css/templates.css'

type Filters = TemplateLibraryData['filters']

const empty: Record<View, string> = {
    all: 'No templates yet. Clone a permitted reference and its analysis becomes your first template.',
    not_refined: 'Nothing is waiting for refinement. New analyses appear here first.',
    refining: 'No refinement is open.',
    ready: 'No revision is approved yet. Refine and approve a tested sample first.',
    scheduled: 'No ready template has an enabled schedule.',
    archived: 'Nothing is archived.',
}

/** Query string for the library, omitting defaults so URLs stay short and shareable. */
const query = (f: Filters) =>
    Object.fromEntries(
        Object.entries(f).filter(([k, v]) => v !== '' && !(k === 'view' && v === 'all')),
    )

/** PLAN2-09/10: the template library with six views, search and filters kept in the query string. */
export function Templates() {
    const { templates, clone } = useStudio()
    const { busy, problem, run } = useFamilyActions()
    const [q, setQ] = useState(templates?.filters.q ?? '')
    const timer = useRef<number>(undefined)
    useEffect(() => () => window.clearTimeout(timer.current), [])
    if (!templates) return null
    const { filters, counts, families, detail } = templates
    if (detail && templates.editor) return <TemplateStudio key={detail.family.id} detail={detail} />
    const visit = (next: Partial<Filters>) =>
        router.get('/templates', query({ ...filters, ...next }), {
            preserveState: true,
            preserveScroll: true,
            replace: true,
            only: ['templates'],
        })
    const act = (card: FamilyCard, action: TemplateAction) => {
        if (action.key === 'restore')
            run(card.working!.id, 'restore', { base_id: card.working!.id })
        else if (action.key === 'duplicate' || action.key === 'archive')
            run(card.working!.id, action.key)
    }
    const filtered = filters.q !== '' || filters.style !== '' || filters.language !== ''
    return (
        <div className="template-library">
            {detail && <FamilyDetail key={detail.selected} detail={detail} />}
            <nav className="template-views" aria-label="Template views">
                {views.map(([view, label]) => (
                    <Link
                        key={view}
                        href={'/templates'}
                        data={query({ ...filters, view })}
                        preserveScroll
                        aria-current={!detail && filters.view === view ? 'page' : undefined}
                    >
                        {label} <span className="template-count">{counts[view]}</span>
                    </Link>
                ))}
            </nav>
            <form
                role="search"
                className="template-filters"
                onSubmit={(e) => {
                    e.preventDefault()
                    window.clearTimeout(timer.current)
                    visit({ q })
                }}
            >
                <label className="template-search">
                    <Search size={16} aria-hidden="true" />
                    <span className="sr-only">Search templates</span>
                    <input
                        type="search"
                        name="q"
                        value={q}
                        maxLength={100}
                        placeholder="Search templates"
                        autoComplete="off"
                        onChange={(e) => {
                            const value = e.target.value
                            setQ(value)
                            window.clearTimeout(timer.current)
                            timer.current = window.setTimeout(() => visit({ q: value }), 350)
                        }}
                    />
                </label>
                <label>
                    <span>Style</span>
                    <select
                        name="style"
                        value={filters.style}
                        onChange={(e) => visit({ style: e.target.value as Filters['style'] })}
                    >
                        <option value="">Any style</option>
                        {Object.entries(styles).map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </select>
                </label>
                <label>
                    <span>Language</span>
                    <select
                        name="language"
                        value={filters.language}
                        onChange={(e) => visit({ language: e.target.value as Filters['language'] })}
                    >
                        <option value="">Any language</option>
                        {Object.entries(languages).map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </select>
                </label>
            </form>
            <p className="template-summary" aria-live="polite">
                {families.length} {families.length === 1 ? 'template' : 'templates'} in{' '}
                {views.find(([v]) => v === filters.view)![1]}
                {filtered && ' matching the filters'}
            </p>
            {problem && (
                <p role="alert" className="template-problem">
                    {problem.text}{' '}
                    {problem.compare && <Link href={problem.compare}>Compare the current version</Link>}
                </p>
            )}
            {families.length ? (
                <div className="template-grid">
                    {families.map((card) => (
                        <TemplateCard key={card.id} card={card} busy={busy} act={act} />
                    ))}
                </div>
            ) : (
                <div className="panel template-empty">
                    <p>{filtered ? 'No templates match these filters.' : empty[filters.view]}</p>
                    <div className="row wrap">
                        {filtered && (
                            <Link className="button" href="/templates" data={query({ ...filters, q: '', style: '', language: '' })} onClick={() => setQ('')}>
                                Clear filters
                            </Link>
                        )}
                        <button type="button" className="button primary" onClick={() => clone.open()}>
                            <Copy size={15} aria-hidden="true" /> Clone a reference
                        </button>
                    </div>
                </div>
            )}
            {filters.view === 'all' && !detail && (
                <section className="template-starters" aria-labelledby="starters-heading">
                    <h2 id="starters-heading">Start a video from a format</h2>
                    <TemplateCards />
                </section>
            )}
        </div>
    )
}
