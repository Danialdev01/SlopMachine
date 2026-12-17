import { router, usePage } from '@inertiajs/react'
import { useEffect, useState } from 'react'
import { StudioContext, type StudioState } from './context'
import { DraftDetail } from './DraftDetail'
import { DraftForm } from './DraftForm'
import { PeriodSelect } from './Filters'
import { Claim } from './Identity'
import { CloneModal, isActive, useCloneJobs } from './components/CloneModal'
import { Layout } from './Layout'
import { Analytics, Overview } from './pages/Dashboard'
import { Calendar } from './pages/Calendar'
import { Create } from './pages/Create'
import { Directory } from './pages/Directory'
import { Settings } from './pages/Manage'
import { Project } from './pages/Project'
import { Research } from './pages/Research'
import { Templates } from './pages/Templates'
import { Videos } from './pages/Videos'
import { type Item, type Page, type StudioProps } from './types'

export function Studio(props: StudioProps) {
    // A brand switch remounts everything, clearing stale selections and previews.
    return (
        <Workspace
            key={props.brand.id + (props.project?.id ?? '')}
            {...props}
        />
    )
}

function Workspace(props: StudioProps) {
    const {
        props: { errors },
    } = usePage()
    const page = props.currentPage
    const { brand, formats, platforms, claimCount } = props
    const [editing, setEditing] = useState<Item>()
    const [detail, setDetail] = useState<Item>()
    const [busy, setBusy] = useState(false)
    const [period, setPeriod] = useState(1)
    const [metric, setMetric] = useState(0)
    const [notice, setNotice] = useState('')
    // Clone state lives here so the modal, header trigger and activity row share it across pages.
    const cloneJobs = useCloneJobs(brand.id)
    const [cloneOpen, setCloneOpen] = useState(false)
    const [cloneJob, setCloneJob] = useState<string>()
    const cloneLatest =
        cloneJobs.jobs.find(
            (j) => isActive(j) || ['needs_input', 'failed'].includes(j.state),
        ) ?? cloneJobs.jobs[0]
    const demoKey = 'examples:' + brand.id
    const [demo, showDemo] = useState(
        () => localStorage.getItem(demoKey) === 'visible',
    )
    useEffect(() => {
        if (!notice) return
        const t = setTimeout(() => setNotice(''), 3000)
        return () => clearTimeout(t)
    }, [notice])
    function go(next: Page) {
        router.get(props.pagePaths[next])
    }
    const state: StudioState = {
        ...props,
        page,
        demo,
        setDemo: (on) => {
            showDemo(on)
            localStorage.setItem(demoKey, on ? 'visible' : 'hidden')
        },
        busy,
        setBusy,
        go,
        open: setDetail,
        notify: setNotice,
        clone: {
            open: (jobId) => {
                // Account status and activity are re-read whenever the modal opens.
                cloneJobs.refresh()
                setCloneJob(jobId)
                setCloneOpen(true)
            },
            latest: cloneLatest,
            update: cloneJobs.upsert,
        },
    }
    const reporting = { period, metric, setMetric }
    const content = {
        Overview: <Overview {...reporting} />,
        Analytics: <Analytics {...reporting} />,
        Videos: <Videos />,
        Research: <Research />,
        Calendar: <Calendar />,
        Create: <Create />,
        Templates: <Templates />,
        Accounts: <Directory key="accounts" ai={false} />,
        'AI providers': <Directory key="providers" ai />,
        Settings: <Settings />,
    }[page]
    return (
        <StudioContext.Provider value={state}>
            <Layout
                notice={notice}
                actions={
                    demo &&
                    (page === 'Overview' || page === 'Analytics') && (
                        <PeriodSelect period={period} set={setPeriod} />
                    )
                }
            >
                {claimCount > 0 && <Claim count={claimCount} brand={brand} />}
                {!editing &&
                    page !== 'Create' &&
                    !detail &&
                    Object.values(errors).map((e) => (
                        <p key={e} role="alert">
                            {e}
                        </p>
                    ))}
                {props.project ? (
                    <Project
                        project={props.project}
                        delivery={props.delivery}
                    />
                ) : (
                    content
                )}
            </Layout>
            {editing && (
                <DraftForm
                    brand={brand}
                    formats={formats}
                    platforms={platforms}
                    draft={editing}
                    close={() => setEditing(undefined)}
                    done={() => {
                        setEditing(undefined)
                        setNotice('Draft saved')
                    }}
                />
            )}
            {cloneOpen && (
                <CloneModal
                    brand={brand.id}
                    jobId={cloneJob}
                    jobs={cloneJobs.jobs}
                    profiles={cloneJobs.profiles}
                    close={() => setCloneOpen(false)}
                    update={cloneJobs.upsert}
                    show={setCloneJob}
                />
            )}
            {detail && (
                <DraftDetail
                    item={detail}
                    close={() => setDetail(undefined)}
                    edit={(item) => {
                        setEditing(item)
                        setDetail(undefined)
                    }}
                />
            )}
        </StudioContext.Provider>
    )
}
