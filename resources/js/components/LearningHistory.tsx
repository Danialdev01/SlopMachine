import { useEffect, useState } from 'react'
import { planApi } from '../planApi'
import { useStudio } from '../context'
import { TemplateRecommendations } from './TemplateRecommendations'

type Decision = {
    id: string
    proposed_change: string
    state: string
    confidence: string
    reports: number
    metric: string
    low: string | null
    high: string | null
    versions: number[]
}

export function LearningHistory({ familyId }: { familyId: string }) {
    const { brand } = useStudio()
    const [items, setItems] = useState<Decision[]>()
    const [failed, setFailed] = useState(false)
    useEffect(() => {
        let active = true
        setItems(undefined)
        setFailed(false)
        planApi<Decision[]>(
            '/v1/families/' + familyId + '/learning?brand_id=' + brand.id,
        )
            .then((rows) => {
                if (active) setItems(rows)
            })
            .catch(() => {
                if (active) setFailed(true)
            })
        return () => {
            active = false
        }
    }, [brand.id, familyId])
    return (
        <>
        <TemplateRecommendations familyId={familyId} />
        <details>
            <summary>
                Experiment history {items && '(' + items.length + ')'}
            </summary>
            {failed ? (
                <p role="alert">Could not load experiment history.</p>
            ) : !items ? (
                <p>Loading evidence…</p>
            ) : !items.length ? (
                <p>No recommendations from this family yet.</p>
            ) : (
                items.map((r) => (
                    <article key={r.id}>
                        <strong>{r.proposed_change}</strong>
                        <p>
                            Revision {r.versions.join(', ')} ·{' '}
                            {r.state.replaceAll('_', ' ')} · {r.reports} reports
                            · {r.confidence} confidence
                        </p>
                        <p>
                            {r.metric} ·{' '}
                            {r.low != null && r.high != null
                                ? r.low + ' to ' + r.high + ' percentage points'
                                : 'Interval unavailable'}
                        </p>
                    </article>
                ))
            )}
            <a href="/analytics">Review experiments and strategy versions</a>
        </details>
        </>
    )
}
