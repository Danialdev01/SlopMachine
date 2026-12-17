import { router, usePage } from '@inertiajs/react'
import { useEffect, useState } from 'react'
import { VideoCards } from '../Cards'
import { useStudio } from '../context'
import { recent, upcoming } from '../data'
import { Pager, VideoToolbar } from '../Filters'

/** Search, status and page live in the URL so deep links and Back work. */
export function Videos() {
    const { brand, projects, drafts, films, pagination, demo, busy, setBusy } =
        useStudio()
    const { searchParams } = new URL(usePage().url, window.location.origin)
    const [query, setQuery] = useState(searchParams.get('q') ?? '')
    const status = searchParams.get('status') ?? 'all'
    function load(q: string, s: string, n = 1, replace = false) {
        router.get(
            '/videos',
            { q, status: s, page: n, brand: brand.id },
            {
                preserveState: true,
                replace,
                onStart: () => setBusy(true),
                onFinish: () => setBusy(false),
            },
        )
    }
    useEffect(() => {
        if (query === (searchParams.get('q') ?? '')) return
        const t = setTimeout(() => load(query, status, 1, true), 300)
        return () => clearTimeout(t)
    }, [query, status])
    const term = query.trim().toLowerCase()
    const examples =
        demo && status === 'all' && pagination.page === 1
            ? [...recent, ...upcoming].filter((x) =>
                  x.title.toLowerCase().includes(term),
              )
            : []
    return (
        <>
            {projects.length > 0 && (
                <details className="project-list">
                    <summary>Projects ({projects.length})</summary>
                    {projects.map((p) => (
                        <button
                            key={p.id}
                            onClick={() => router.get('/projects/' + p.id)}
                        >
                            {p.premise} · v{p.revision}
                        </button>
                    ))}
                </details>
            )}
            <VideoToolbar
                query={query}
                setQuery={setQuery}
                status={status}
                setStatus={(s) => load(query, s)}
            />
            <div aria-busy={busy}>
                {busy && <p aria-live="polite">Loading drafts…</p>}
                <VideoCards films={films} items={[...drafts, ...examples]} />
            </div>
            <Pager
                page={pagination.page}
                last={pagination.last}
                busy={busy}
                go={(n) => load(query, status, n)}
            />
        </>
    )
}
