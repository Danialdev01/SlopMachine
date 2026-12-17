import { useState } from 'react'

export type Notice = {
    id: number
    kind: string
    reason: string
    at: string
    schedule: string | null
    occurrence: string | null
}

const KINDS: Record<string, string> = {
    held: 'Release held',
    missed: 'Release missed',
    cancelled: 'Release cancelled',
    blocked: 'Destination blocked',
    review: 'Review needed',
    waiting: 'Delivery waiting',
    production: 'Generation failed',
    failed: 'Delivery failed',
    needs_review: 'Review needed',
    paused: 'Schedule paused',
}

/** Studio activity: schedule failures and pause reasons, newest first. */
export function ScheduleActivity({
    notices,
    onShow,
}: {
    notices: Notice[]
    onShow: (occurrence: string) => void
}) {
    const [all, setAll] = useState(false)
    return (
        <section className="cal-panel" aria-labelledby="cal-activity">
            <h2 id="cal-activity">Studio activity</h2>
            {!notices.length && <p>No schedule problems to report.</p>}
            <ul className="cal-activity" id="cal-activity-list">
                {(all ? notices : notices.slice(0, 5)).map((n) => (
                    <li key={n.id}>
                        <div>
                            <strong>{KINDS[n.kind] ?? n.kind}</strong>{' '}
                            <time dateTime={n.at}>
                                {new Date(n.at).toLocaleString('en-GB', {
                                    dateStyle: 'medium',
                                    timeStyle: 'short',
                                })}
                            </time>
                            <p>
                                {n.schedule && `${n.schedule}: `}
                                {n.reason}
                            </p>
                        </div>
                        {n.occurrence && (
                            <button
                                type="button"
                                onClick={() => onShow(n.occurrence!)}
                            >
                                Show release
                            </button>
                        )}
                    </li>
                ))}
            </ul>
            {notices.length > 5 && (
                <button
                    type="button"
                    className="cal-more"
                    aria-expanded={all}
                    aria-controls="cal-activity-list"
                    onClick={() => setAll(!all)}
                >
                    {all ? 'Show fewer' : `Show all ${notices.length}`}
                </button>
            )}
        </section>
    )
}
