import { router } from '@inertiajs/react'
import { useState } from 'react'
import { useStudio } from '../../context'
import { planApi } from '../../planApi'

type Problem = { text: string; compare?: string }

/** Archive, duplicate and restore. One request at a time; a stale base returns a comparison link. */
export function useFamilyActions() {
    const { brand, notify } = useStudio()
    const [busy, setBusy] = useState('')
    const [problem, setProblem] = useState<Problem>()
    async function run(
        id: string,
        action: 'archive' | 'duplicate' | 'restore',
        data: Record<string, unknown> = {},
    ) {
        if (busy) return
        setBusy(id + action)
        setProblem(undefined)
        try {
            const result = await planApi<{ id?: string }>(
                `/v1/templates/${id}/${action}`,
                { brand_id: brand.id, ...data },
            )
            notify(
                {
                    archive: 'Archived. Schedules are paused.',
                    duplicate: 'Duplicated as a new unscheduled draft.',
                    restore: 'Restored as a new version.',
                }[action],
            )
            if (action === 'restore' && result.id && location.pathname !== '/templates')
                router.visit('/templates/' + result.id, { preserveScroll: true })
            else router.reload({ only: ['templates'] })
        } catch (e) {
            const body = (e as { body?: { message?: string; compare?: string } }).body
            setProblem({
                text: body?.message ?? (e instanceof Error ? e.message : 'Try again.'),
                compare: body?.compare,
            })
        } finally {
            setBusy('')
        }
    }
    return { busy, problem, run, clear: () => setProblem(undefined) }
}
