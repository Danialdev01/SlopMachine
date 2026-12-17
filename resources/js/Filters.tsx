import { CalendarRange, ChevronDown, Search } from 'lucide-react'

export function PeriodSelect({
    period,
    set,
}: {
    period: number
    set: (n: number) => void
}) {
    return (
        <label className="select date">
            <CalendarRange size={16} />
            <select
                aria-label="Reporting period"
                value={period}
                onChange={(e) => set(Number(e.target.value))}
            >
                {[7, 30, 90].map((n, i) => (
                    <option key={n} value={i}>
                        Last {n} days
                    </option>
                ))}
            </select>
            <ChevronDown size={15} />
        </label>
    )
}

export function VideoToolbar({
    query,
    setQuery,
    status,
    setStatus,
}: {
    query: string
    setQuery: (q: string) => void
    status: string
    setStatus: (s: string) => void
}) {
    return (
        <div className="toolbar">
            <label>
                <Search size={17} />
                <input
                    type="search"
                    aria-label="Search videos"
                    placeholder="Search videos"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                />
            </label>
            <select
                aria-label="Video status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
            >
                <option value="all">All</option>
                <option value="draft">Drafts</option>
                <option value="archived">Archived</option>
            </select>
        </div>
    )
}

export function Pager({
    page,
    last,
    busy,
    go,
}: {
    page: number
    last: number
    busy: boolean
    go: (n: number) => void
}) {
    if (last <= 1 && page <= 1) return null
    return (
        <div className="spread pager">
            <button disabled={busy || page <= 1} onClick={() => go(page - 1)}>
                Previous
            </button>
            <small>
                Page {page} of {last}
            </small>
            <button
                disabled={busy || page >= last}
                onClick={() => go(page + 1)}
            >
                Next
            </button>
        </div>
    )
}
