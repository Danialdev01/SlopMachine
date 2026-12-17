import { createContext, useContext } from 'react'
import type { CloneJob } from './components/CloneModal'
import type { Item, Page, StudioProps } from './types'

export type StudioState = StudioProps & {
    page: Page
    demo: boolean
    setDemo: (on: boolean) => void
    busy: boolean
    setBusy: (busy: boolean) => void
    go: (next: Page) => void
    open: (item: Item) => void
    notify: (message: string) => void
    clone: {
        /** Open the Clone modal, on a job's activity when given. */
        open: (jobId?: string) => void
        /** The job the persistent activity row follows. */
        latest?: CloneJob
        update: (job: CloneJob) => void
    }
}
export const StudioContext = createContext<StudioState | null>(null)
export function useStudio(): StudioState {
    const state = useContext(StudioContext)
    if (!state) throw new Error('useStudio outside Studio')
    return state
}
