import { router, usePage } from '@inertiajs/react'
import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Cover, Platform } from './Cards'
import { useStudio } from './context'
import { Modal } from './DraftForm'
import type { Item } from './types'

/** Saved drafts can be edited, archived or deleted. Example cards are read-only. */
export function DraftDetail({
    item,
    close,
    edit,
}: {
    item: Item
    close: () => void
    edit: (item: Item) => void
}) {
    const { brand, busy, setBusy, notify } = useStudio()
    const { errors } = usePage().props
    const [confirm, setConfirm] = useState(false)
    const request = {
        onStart: () => setBusy(true),
        onFinish: () => setBusy(false),
    }
    return (
        <Modal name={confirm ? 'Delete draft?' : item.title} close={close}>
            {Object.values(errors).map((e) => (
                <p key={e} role="alert">
                    {e}
                </p>
            ))}
            {confirm ? (
                <>
                    <p>“{item.title}” will be permanently removed.</p>
                    <button
                        className="danger"
                        disabled={busy}
                        onClick={() =>
                            router.delete('/drafts/' + item.id, {
                                data: {
                                    revision: item.revision,
                                    brand_id: brand.id,
                                },
                                ...request,
                                onSuccess: () => {
                                    close()
                                    notify('Draft deleted')
                                },
                            })
                        }
                    >
                        Delete draft
                    </button>
                </>
            ) : (
                <>
                    {item.image !== undefined && <Cover item={item} />}
                    <p className="row">
                        <Platform name={item.platform} />
                        {item.platform} · {item.format}
                    </p>
                    {item.id ? (
                        <>
                            {!item.archived_at && (
                                <button
                                    className="primary"
                                    onClick={() => edit(item)}
                                >
                                    Edit draft
                                </button>
                            )}
                            {!item.archived_at && (
                                <button
                                    disabled={busy}
                                    onClick={() =>
                                        router.post(
                                            '/v1/drafts/' +
                                                item.id +
                                                '/promote',
                                            {
                                                brand_id: brand.id,
                                                revision: item.revision,
                                                budget_limit_minor: 0,
                                            },
                                            request,
                                        )
                                    }
                                >
                                    Open free project
                                </button>
                            )}
                            <button
                                disabled={busy}
                                onClick={() =>
                                    router.post(
                                        '/drafts/' + item.id + '/archive',
                                        {
                                            revision: item.revision,
                                            brand_id: brand.id,
                                        },
                                        { ...request, onSuccess: close },
                                    )
                                }
                            >
                                {item.archived_at
                                    ? 'Restore draft'
                                    : 'Archive draft'}
                            </button>
                            <button
                                className="danger"
                                onClick={() => setConfirm(true)}
                            >
                                <Trash2 size={16} />
                                Delete draft
                            </button>
                        </>
                    ) : (
                        <p className="example-note">
                            {item.views
                                ? item.views + ' views'
                                : item.time + ' MYT'}{' '}
                            · Example only. This card is fictional and cannot be
                            edited, generated, scheduled, published or measured.
                        </p>
                    )}
                </>
            )}
        </Modal>
    )
}
