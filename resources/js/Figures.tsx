import type { Figure } from './types'

const full = new Intl.NumberFormat('en')
const when = (iso: string) =>
    new Date(iso).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    })

/** Live figures. A metric without an authorized source reads Unknown, never 0. */
export function Figures({ figures }: { figures: Figure[] }) {
    return (
        <section className="figures" aria-label="Studio figures">
            {figures.map((f) => (
                <div className="panel figure" key={f.key}>
                    <span className="row">{f.label}</span>
                    <strong className={f.value === null ? 'unknown' : ''}>
                        {f.value === null ? 'Unknown' : full.format(f.value)}
                    </strong>
                    <small className="source">
                        {f.source} ·{' '}
                        {f.refreshed_at ? (
                            <>
                                refreshed{' '}
                                <time dateTime={f.refreshed_at}>
                                    {when(f.refreshed_at)}
                                </time>
                            </>
                        ) : (
                            'never refreshed'
                        )}
                    </small>
                </div>
            ))}
        </section>
    )
}
