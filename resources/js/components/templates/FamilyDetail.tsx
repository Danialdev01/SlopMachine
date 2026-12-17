import { Link } from '@inertiajs/react'
import { Archive, CopyPlus, GitCompare, History, RotateCcw } from 'lucide-react'
import { useId } from 'react'
import type { FamilyDetail as Detail } from './types'
import { useFamilyActions } from './useFamilyActions'

const origins = {
    analysis: 'From analysis',
    restore: 'Restored',
    duplicate: 'Duplicated',
    refinement: 'Refinement',
}
const statuses: Record<string, string> = {
    pending_review: 'Needs review',
    too_similar: 'Too similar · held',
    approved: 'Approved',
    rejected: 'Rejected',
    revoked: 'Revoked',
}
const show = (value: unknown) =>
    value === null || value === undefined ? '—' : typeof value === 'string' ? value : JSON.stringify(value)

/** /templates/{id}: version history, comparison, restore, duplicate and archive (PLAN2-12). */
export function FamilyDetail({ detail }: { detail: Detail }) {
    const id = useId()
    const { busy, problem, run } = useFamilyActions()
    const { family, versions, diff } = detail
    const working = versions.find((v) => v.working)!
    const archived = !!family.archived_at
    const version = (vid: string) => versions.find((v) => v.id === vid)?.version
    return (
        <section className="panel template-detail" aria-labelledby={id}>
            <div className="spread">
                <div>
                    <h2 id={id}>{family.name}</h2>
                    <small>
                        {archived ? 'Archived · read-only history' : `Working v${working.version}`}
                        {family.approved_id && ` · approved v${version(family.approved_id)}`}
                        {family.duplicated_from_id && ' · duplicated from another family'}
                    </small>
                </div>
                <div className="row wrap">
                    {!archived && detail.spec && <Link className="button" href={`/templates/${working.id}/refine`}>Refine</Link>}
                    <button
                        type="button"
                        className="button"
                        disabled={!!busy}
                        onClick={() => run(detail.selected, 'duplicate')}
                    >
                        <CopyPlus size={15} aria-hidden="true" /> Duplicate
                    </button>
                    {archived ? (
                        <button
                            type="button"
                            className="button primary"
                            disabled={!!busy}
                            onClick={() => run(detail.selected, 'restore', { base_id: family.working_id })}
                        >
                            <RotateCcw size={15} aria-hidden="true" /> Restore
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="button"
                            disabled={!!busy}
                            onClick={() => run(detail.selected, 'archive')}
                        >
                            <Archive size={15} aria-hidden="true" /> Archive
                        </button>
                    )}
                </div>
            </div>
            {problem && (
                <p role="alert" className="template-problem">
                    {problem.text}{' '}
                    {problem.compare && <Link href={problem.compare}>Compare the current version</Link>}
                </p>
            )}
            <div className="template-history">
                <h3>
                    <History size={16} aria-hidden="true" /> Versions
                </h3>
                <ol>
                    {[...versions].reverse().map((v) => (
                        <li key={v.id} aria-current={v.id === detail.selected ? 'true' : undefined}>
                            <span>
                                <b>v{v.version}</b> · {origins[v.origin]}
                                {v.based_on_id && version(v.based_on_id) && ` v${version(v.based_on_id)}`} ·{' '}
                                {statuses[v.status] ?? v.status}
                                {v.working && <span className="template-badge" data-stage="refining">Working</span>}
                                {v.approved && <span className="template-badge" data-stage="ready">Approved</span>}
                            </span>
                            <span className="row">
                                {v.id !== detail.selected && (
                                    <Link
                                        className="button"
                                        href={`/templates/${detail.selected}?compare=${v.id}`}
                                        preserveScroll
                                        aria-label={`Compare v${v.version} with v${version(detail.selected)}`}
                                    >
                                        <GitCompare size={15} aria-hidden="true" /> Compare
                                    </Link>
                                )}
                                {(!v.working || archived) && (
                                    <button
                                        type="button"
                                        className="button"
                                        disabled={!!busy}
                                        aria-label={`Restore v${v.version} as a new version`}
                                        onClick={() => run(v.id, 'restore', { base_id: family.working_id })}
                                    >
                                        <RotateCcw size={15} aria-hidden="true" /> Restore
                                    </button>
                                )}
                            </span>
                        </li>
                    ))}
                </ol>
            </div>
            {diff && (
                <div className="template-diff">
                    <h3>
                        Changes from v{diff.from.version} to v{diff.to.version}
                    </h3>
                    {diff.changes.length === 0 ? (
                        <p>No differences.</p>
                    ) : (
                        <div className="template-diff-scroll" tabIndex={0} role="region" aria-label="Field changes">
                            <table>
                                <thead>
                                    <tr>
                                        <th scope="col">Field</th>
                                        <th scope="col">v{diff.from.version}</th>
                                        <th scope="col">v{diff.to.version}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {diff.changes.map((c) => (
                                        <tr key={c.path}>
                                            <th scope="row">{c.path}</th>
                                            <td>{show(c.before)}</td>
                                            <td>{show(c.after)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}
        </section>
    )
}
