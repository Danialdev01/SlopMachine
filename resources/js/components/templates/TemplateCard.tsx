import { Link } from '@inertiajs/react'
import {
    Archive,
    CalendarClock,
    ChartNoAxesColumn,
    CopyPlus,
    FileVideo,
    GitCompare,
    PencilLine,
    Play,
    RotateCcw,
    ShieldOff,
    Smile,
    Sparkles,
    type LucideIcon,
} from 'lucide-react'
import { useId } from 'react'
import {
    languages,
    styles,
    type FamilyCard,
    type Style,
    type TemplateAction,
} from './types'

const posters: Record<Style, LucideIcon> = {
    faceless: ChartNoAxesColumn,
    flat_cartoon: Smile,
    generative: Sparkles,
}
const icons: Record<TemplateAction['key'], LucideIcon> = {
    refine: PencilLine,
    resume: PencilLine,
    compare: GitCompare,
    generate: Play,
    schedule: CalendarClock,
    duplicate: CopyPlus,
    archive: Archive,
    restore: RotateCcw,
}
const stages: Record<string, string> = {
    not_refined: 'Not refined',
    refining: 'Refining',
    ready: 'Ready',
    archived: 'Archived',
}
const seconds = (ms: number) => Math.round(ms / 1000)
export const duration = (range?: [number, number] | null) =>
    !range
        ? 'Unknown'
        : range[0] === range[1]
          ? `${seconds(range[0])} s`
          : `${seconds(range[0])}–${seconds(range[1])} s`
const when = (iso: string) =>
    new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
    }).format(new Date(iso))

/** Neutral style poster shown until an approved, permitted cover exists. */
export function Poster({ style }: { style?: Style | null }) {
    const Icon = style ? posters[style] : FileVideo
    return (
        <div className="template-poster" data-style={style ?? 'unknown'} aria-hidden="true">
            <Icon size={30} />
            <span>{style ? styles[style] : 'Unavailable'}</span>
        </div>
    )
}

export function TemplateCard({
    card,
    busy,
    act,
}: {
    card: FamilyCard
    busy: string
    act: (card: FamilyCard, action: TemplateAction) => void
}) {
    const id = useId()
    if (card.revoked) {
        return (
            <article className="template-card" data-state="revoked" aria-labelledby={id}>
                <div className="template-poster" data-style="revoked" aria-hidden="true">
                    <ShieldOff size={30} />
                    <span>Unavailable</span>
                </div>
                <h3 id={id}>{card.name}</h3>
                <p className="template-notice">{card.notice}</p>
                <footer>
                    <small>
                        {card.versions} version{card.versions === 1 ? '' : 's'} kept for audit
                    </small>
                </footer>
            </article>
        )
    }
    const status = card.archived ? 'Archived' : (stages[card.stage ?? ''] ?? card.stage)
    const m = card.metrics!
    const reasons = [...new Set(card.actions.map((a) => a.reason).filter((r): r is string => !!r))]
    return (
        <article className="template-card" data-state={card.archived ? 'archived' : card.stage} aria-labelledby={id}>
            {card.cover ? (
                <img src={card.cover} alt="" loading="lazy" decoding="async" />
            ) : (
                <Poster style={card.style} />
            )}
            <div className="template-head">
                <h3 id={id}>
                    <Link className="card-link" href={'/templates/' + card.working!.id}>
                        {card.name}
                    </Link>
                </h3>
                <p className="template-badges">
                    <span className="template-badge" data-stage={card.archived ? 'archived' : card.stage}>
                        {status}
                    </span>
                    {card.held && <span className="template-badge" data-stage="held">Too similar · held</span>}
                    {!card.rights?.current && <span className="template-badge" data-stage="expired">Rights expired</span>}
                </p>
            </div>
            <div className="template-facts">
                <dl>
                    <div>
                        <dt>Style</dt>
                        <dd>{card.style ? styles[card.style] : 'Unknown'}</dd>
                    </div>
                    <div>
                        <dt>Language</dt>
                        <dd>{card.language ? languages[card.language] : 'Unknown'}</dd>
                    </div>
                    <div>
                        <dt>Duration</dt>
                        <dd>{duration(card.duration_ms)}</dd>
                    </div>
                    <div>
                        <dt>Version</dt>
                        <dd>
                            v{card.working!.version}
                            {card.approved && card.approved.id !== card.working!.id
                                ? ` · approved v${card.approved.version}`
                                : card.approved
                                  ? ' · approved'
                                  : ' · draft'}
                        </dd>
                    </div>
                </dl>
                <dl className="template-secondary">
                    <div>
                        <dt>Generated</dt>
                        <dd>{m.generated}</dd>
                    </div>
                    <div>
                        <dt>Destinations</dt>
                        <dd>{m.destinations || 'None'}</dd>
                    </div>
                    <div>
                        <dt>Next run</dt>
                        <dd>{m.next_run ? when(m.next_run) : 'Not scheduled'}</dd>
                    </div>
                    <div>
                        <dt>Performance</dt>
                        <dd>{m.performance === null ? 'Not measured' : m.performance}</dd>
                    </div>
                </dl>
            </div>
            <footer>
                {card.actions.map((action) => {
                    const Icon = icons[action.key]
                    const primary = action.key === card.actions[0].key
                    const content = (
                        <>
                            <Icon size={15} aria-hidden="true" />
                            {action.label}
                        </>
                    )
                    return action.href && action.enabled ? (
                        <Link key={action.key} href={action.href} className={primary ? 'button primary' : 'button'}>
                            {content}
                        </Link>
                    ) : (
                        <button
                            key={action.key}
                            type="button"
                            className={primary ? 'button primary' : 'button'}
                            disabled={!action.enabled || !!busy}
                            aria-describedby={action.reason ? id + 'reason' : undefined}
                            onClick={() => act(card, action)}
                        >
                            {content}
                        </button>
                    )
                })}
                {reasons.length > 0 && (
                    <small id={id + 'reason'} className="template-reason">
                        {reasons.join(' ')}
                    </small>
                )}
            </footer>
        </article>
    )
}
