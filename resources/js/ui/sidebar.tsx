// Adapted from shadcn/ui sidebar (MIT, see SHADCN-LICENSE.md).
// Studio uses native dialog for the mobile Sheet and CSS for the inset layout.
import * as React from 'react'
import { PanelLeft, X } from 'lucide-react'

const mobile = window.matchMedia('(max-width: 1000px)')
function subscribe(change: () => void) {
    mobile.addEventListener('change', change)
    return () => mobile.removeEventListener('change', change)
}

type SidebarContextProps = {
    state: 'expanded' | 'collapsed'
    open: boolean
    setOpen: (open: boolean) => void
    openMobile: boolean
    setOpenMobile: (open: boolean) => void
    isMobile: boolean
    toggleSidebar: () => void
}

const SidebarContext = React.createContext<SidebarContextProps | null>(null)

function useSidebar() {
    const context = React.useContext(SidebarContext)
    if (!context) {
        throw new Error('useSidebar must be used within a SidebarProvider.')
    }

    return context
}

export function SidebarProvider({ children }: React.PropsWithChildren) {
    const isMobile = React.useSyncExternalStore(subscribe, () => mobile.matches)
    const [openMobile, setOpenMobile] = React.useState(false)
    const [open, setOpen] = React.useState(
        () => localStorage.getItem('sidebar_state') !== 'closed',
    )
    React.useEffect(() => {
        localStorage.setItem('sidebar_state', open ? 'open' : 'closed')
    }, [open])
    React.useEffect(() => {
        if (!isMobile) setOpenMobile(false)
    }, [isMobile])
    const toggleSidebar = React.useCallback(() => {
        return isMobile
            ? setOpenMobile((open) => !open)
            : setOpen((open) => !open)
    }, [isMobile, setOpen, setOpenMobile])

    // Adds a keyboard shortcut to toggle the sidebar.
    React.useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (
                event.key === 'b' &&
                !event.repeat &&
                !document.querySelector('dialog[open]:not(.drawer)') &&
                !(
                    event.target instanceof HTMLElement &&
                    (event.target.isContentEditable ||
                        event.target.matches('input,textarea,select'))
                ) &&
                (event.metaKey || event.ctrlKey)
            ) {
                event.preventDefault()
                toggleSidebar()
            }
        }

        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [toggleSidebar])

    // We add a state so that we can do data-state="expanded" or "collapsed".

    const state = open ? 'expanded' : 'collapsed'

    const contextValue = React.useMemo<SidebarContextProps>(
        () => ({
            state,
            open,
            setOpen,
            isMobile,
            openMobile,
            setOpenMobile,
            toggleSidebar,
        }),
        [
            state,
            open,
            setOpen,
            isMobile,
            openMobile,
            setOpenMobile,
            toggleSidebar,
        ],
    )

    return (
        <SidebarContext.Provider value={contextValue}>
            {children}
        </SidebarContext.Provider>
    )
}

export function Sidebar({
    children,
}: {
    children: (close: () => void) => React.ReactNode
}) {
    const { open, state, isMobile, openMobile, setOpenMobile } = useSidebar()
    const drawer = React.useRef<HTMLDialogElement>(null)
    const close = () => setOpenMobile(false)
    React.useEffect(() => {
        if (openMobile) drawer.current?.showModal()
        else drawer.current?.close()
    }, [openMobile, isMobile])
    if (!isMobile)
        return (
            <aside
                id="studio-sidebar"
                data-slot="sidebar"
                data-variant="inset"
                data-state={state}
                className={open ? undefined : 'collapsed'}
            >
                {children(close)}
            </aside>
        )
    return (
        <dialog
            id="studio-sidebar"
            data-slot="sidebar"
            ref={drawer}
            className="drawer"
            aria-label="Navigation"
            onClose={close}
            onClick={(event) => {
                if (event.target === drawer.current) close()
            }}
        >
            <div>
                <button
                    className="close"
                    aria-label="Close navigation"
                    onClick={close}
                >
                    <X size={18} />
                </button>
                {children(close)}
            </div>
        </dialog>
    )
}

export function SidebarTrigger() {
    const { isMobile, open, openMobile, toggleSidebar } = useSidebar()
    return (
        <button
            data-slot="sidebar-trigger"
            className={isMobile ? 'menu' : 'sidebar-toggle'}
            aria-label={isMobile ? 'Open navigation' : 'Toggle sidebar'}
            aria-controls="studio-sidebar"
            aria-expanded={isMobile ? openMobile : open}
            onClick={toggleSidebar}
            title="Toggle sidebar (Ctrl/⌘ B)"
        >
            <PanelLeft size={18} />
        </button>
    )
}

export function SidebarInset({ children }: React.PropsWithChildren) {
    return (
        <main data-slot="sidebar-inset" className="studio">
            {children}
        </main>
    )
}
