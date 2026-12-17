import { useForm } from '@inertiajs/react'
import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { Brand, Item } from './types'
export function Modal({
    name,
    close,
    stay = false,
    children,
}: {
    name: string
    close: () => void
    /** Keep the dialog open when its backdrop is clicked. */
    stay?: boolean
    children: ReactNode
}) {
    const ref = useRef<HTMLDialogElement>(null)
    useEffect(() => {
        // React removes the dialog before the browser can restore focus, so
        // return focus to the control that opened it.
        const opener = document.activeElement
        const dialog = ref.current!
        dialog.showModal()
        return () => {
            dialog.close()
            if (opener instanceof HTMLElement && opener.isConnected)
                opener.focus()
        }
    }, [])
    return (
        <dialog
            ref={ref}
            aria-label={name}
            onCancel={close}
            onClick={(e) => {
                if (!stay && e.target === ref.current) close()
            }}
        >
            <div className="modal">
                <div className="spread">
                    <h2>{name}</h2>
                    <button aria-label="Close" onClick={close}>
                        <X size={20} />
                    </button>
                </div>
                {children}
            </div>
        </dialog>
    )
}
export function DraftForm({
    draft,
    formats,
    platforms,
    brand,
    close,
    done,
}: {
    draft: Item
    formats: string[]
    platforms: string[]
    brand: Brand
    close: () => void
    done: () => void
}) {
    const form = useForm({
        title: draft.title,
        format: draft.format,
        platform: draft.platform,
        revision: draft.revision,
        brand_id: brand.id,
    })
    return (
        <Modal name="Edit draft" close={close}>
            <form
                onSubmit={(e) => {
                    e.preventDefault()
                    form.patch('/drafts/' + draft.id, {
                        onSuccess: done,
                        preserveState: true,
                    })
                }}
            >
                <label>
                    Video title
                    <input
                        autoFocus
                        required
                        maxLength={100}
                        placeholder="Give your idea a title"
                        value={form.data.title}
                        onChange={(e) => form.setData('title', e.target.value)}
                    />
                </label>
                <label>
                    Template
                    <select
                        value={form.data.format}
                        onChange={(e) => form.setData('format', e.target.value)}
                    >
                        {!formats.includes(form.data.format) && (
                            <option disabled value={form.data.format}>
                                {form.data.format} (legacy)
                            </option>
                        )}
                        {formats.map((f) => (
                            <option key={f}>{f}</option>
                        ))}
                    </select>
                </label>
                <label>
                    Target platform
                    <select
                        value={form.data.platform}
                        onChange={(e) =>
                            form.setData('platform', e.target.value)
                        }
                    >
                        {!platforms.includes(form.data.platform) && (
                            <option disabled value={form.data.platform}>
                                {form.data.platform} (legacy)
                            </option>
                        )}
                        {platforms.map((f) => (
                            <option key={f}>{f}</option>
                        ))}
                    </select>
                </label>
                <small>
                    Saved to {brand.name}. No video will be generated or posted.
                </small>
                {Object.values(form.errors).map((e) => (
                    <p role="alert" key={e}>
                        {e}
                    </p>
                ))}
                {form.errors.revision && (
                    <button
                        type="button"
                        onClick={() => window.location.reload()}
                    >
                        Discard edits and reload latest drafts
                    </button>
                )}
                <button
                    className="primary"
                    disabled={form.processing || !form.data.title.trim()}
                >
                    {form.processing ? 'Saving…' : 'Save draft'}
                </button>
            </form>
        </Modal>
    )
}
