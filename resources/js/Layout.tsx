import { CloneActivity, isActive } from './components/CloneModal'
import { Head, Link, router } from '@inertiajs/react'
import { useEffect, type ReactNode } from 'react'
import {
    BookOpen,
    CirclePlus,
    Copy,
    CalendarDays,
    ChartNoAxesCombined,
    Check,
    Clapperboard,
    ChevronsUpDown,
    LayoutDashboard,
    PanelsTopLeft,
    Radio,
    Cpu,
    Settings,
} from 'lucide-react'
import {
    SidebarProvider,
    Sidebar,
    SidebarInset,
    SidebarTrigger,
} from './ui/sidebar'
import { useStudio } from './context'
import { Logo, SignOut } from './Identity'
import { demoAsOf } from './data'
import { pages, type Page } from './types'

const icons = [
    LayoutDashboard,
    ChartNoAxesCombined,
    Clapperboard,
    CalendarDays,
    PanelsTopLeft,
    BookOpen,
    Radio,
    Cpu,
    Settings,
]
const groups: Record<number, string> = {
    2: 'Production',
    6: 'Workspace',
}

function Navigation({ close }: { close: () => void }) {
    const { brand, brands, page, pagePaths, go, pagination, demo, user } =
        useStudio()
    const to = (next: Page) => {
        close()
        go(next)
    }
    return (
        <>
            <div data-slot="sidebar-header">
                <Logo />
            </div>
            <nav data-slot="sidebar-content" aria-label="Studio">
                {pages.map((p, i) => {
                    const Icon = icons[i]
                    return (
                        <div
                            key={p}
                            className={i === 6 ? 'workspace-start' : undefined}
                        >
                            {groups[i] && (
                                <div className="navlabel">{groups[i]}</div>
                            )}
                            <Link
                                data-slot="sidebar-menu-button"
                                href={pagePaths[p]}
                                onStart={close}
                                aria-current={p === page ? 'page' : undefined}
                            >
                                <Icon size={17} />
                                {p}
                                {p === 'Videos' && pagination.total > 0 && (
                                    <small>{pagination.total}</small>
                                )}
                            </Link>
                        </div>
                    )
                })}
            </nav>
            <div className="sidebottom" data-slot="sidebar-footer">
                <label className="brand-picker">
                    Active brand
                    <select
                        value={brand.id}
                        onChange={(e) => {
                            close()
                            router.post(
                                '/switch',
                                { brand_id: e.target.value },
                                { preserveState: false },
                            )
                        }}
                    >
                        {brands.map((b) => (
                            <option key={b.id} value={b.id}>
                                {b.name}
                            </option>
                        ))}
                    </select>
                </label>
                <details className="profile-menu">
                    <summary className="profile">
                        <b>{user.name[0].toUpperCase()}</b>
                        <span>
                            {user.name}
                            <small>{user.email}</small>
                        </span>
                        <ChevronsUpDown size={16} />
                    </summary>
                    <div>
                        <small>
                            {demo ? 'Demo workspace' : 'Draft workspace'}
                        </small>
                        <button onClick={() => to('Settings')}>
                            <Settings size={16} />
                            Settings
                        </button>
                        <SignOut />
                    </div>
                </details>
            </div>
        </>
    )
}

/** Shown only while work is stopped, so a stop is never forgotten. Settings has the switches. */
function Halted() {
    const { controls, pagePaths } = useStudio()
    return (
        <Link className="halted" href={pagePaths.Settings + '#stop'}>
            {[
                controls.spending_frozen && 'Spending frozen',
                controls.work_paused && 'All work paused',
            ]
                .filter(Boolean)
                .join(' · ')}
        </Link>
    )
}

/** Shared studio shell: sidebar, mobile drawer, header and status toast. */
export function Layout({
    actions,
    notice,
    children,
}: {
    actions?: ReactNode
    notice: string
    children: ReactNode
}) {
    const { page, brand, demo, pagePaths, project, clone, controls } =
        useStudio()
    const halted = controls.spending_frozen || controls.work_paused
    useEffect(() => {
        // Without interest invokers, fall back to a native tooltip.
        if (!('interestForElement' in HTMLButtonElement.prototype))
            document
                .querySelector('.clone-trigger')
                ?.setAttribute('title', 'Clone a reference video')
    }, [])
    return (
        <SidebarProvider>
            <Head title={page + ' · SlopMachine'} />
            <Sidebar>{(close) => <Navigation close={close} />}</Sidebar>
            <SidebarInset>
                <header>
                    <div className="row">
                        <SidebarTrigger />
                        <h1>{project ? 'Project' : page}</h1>
                        {demo && <small className="mobile-demo">Demo</small>}
                    </div>
                    <div className="actions">
                        {actions}
                        <button
                            type="button"
                            className="clone-trigger"
                            interestfor="clone-tip"
                            aria-describedby="clone-tip"
                            onClick={() => clone.open()}
                        >
                            <Copy size={17} aria-hidden="true" />
                            <span className="clone-label">Clone</span>
                            {clone.latest && isActive(clone.latest) && (
                                <i className="clone-busy" aria-hidden="true" />
                            )}
                        </button>
                        <div id="clone-tip" popover="hint" role="tooltip">
                            Clone a reference video
                        </div>
                        <Link
                            className="primary new-video"
                            href={pagePaths.Create}
                            aria-current={page === 'Create' ? 'page' : undefined}
                        >
                            <CirclePlus size={17} aria-hidden="true" />
                            New video
                        </Link>
                    </div>
                </header>
                {(demo || clone.latest || halted) && (
                    <div className="context">
                        {demo && (
                            <span>
                                <strong>{brand.name}</strong> · Demo examples
                                through {demoAsOf}
                            </span>
                        )}
                        {clone.latest && (
                            <CloneActivity
                                brand={brand.id}
                                job={clone.latest}
                                reopen={() => clone.open(clone.latest?.id)}
                                update={clone.update}
                            />
                        )}
                        {halted && <Halted />}
                    </div>
                )}
                {children}
            </SidebarInset>
            {notice && (
                <div role="status">
                    <Check size={18} />
                    {notice}
                </div>
            )}
        </SidebarProvider>
    )
}
