import { Check, LayoutGrid, Search, Sparkles, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CreateData, Style } from './types'

/** The video style under "Describe it": the chosen card, with every style in a dialog. Empty is Auto. */
export function StylePicker({
    styles,
    value,
    picked,
    change,
}: {
    styles: CreateData['styles']
    value: string | null
    /** The AI chose this style; shown until the owner changes it. */
    picked: boolean
    change: (id: string | null) => void
}) {
    const [open, setOpen] = useState(false)
    const chosen = styles.styles.find((s) => s.id === value) ?? null
    return (
        <section className="create-style" aria-labelledby="style-heading">
            <div className="create-style-head">
                <h3 id="style-heading">Video style</h3>
                <small>{styles.styles.length} styles</small>
            </div>
            <div className="create-style-chosen">
                {chosen ? (
                    <img src={chosen.image} alt="" width={72} height={128} />
                ) : (
                    <span className="create-style-auto" aria-hidden="true">
                        <Sparkles size={22} />
                    </span>
                )}
                <div>
                    <strong>
                        {chosen ? chosen.title : 'Auto'}
                        {chosen && picked && <em>Picked by AI</em>}
                    </strong>
                    <small>
                        {chosen
                            ? (chosen.inspired_by ? `Inspired by ${chosen.inspired_by}. ` : '') + chosen.tagline
                            : 'The AI picks a style when you press Improve with AI or when it writes the draft.'}
                    </small>
                    <div className="create-style-actions">
                        <button type="button" className="create-button" onClick={() => setOpen(true)}>
                            <LayoutGrid size={15} aria-hidden="true" />
                            {chosen ? 'Change style' : 'Browse styles'}
                        </button>
                        {chosen && (
                            <button type="button" className="create-quiet" onClick={() => change(null)}>
                                <Sparkles size={15} aria-hidden="true" />
                                Use Auto
                            </button>
                        )}
                    </div>
                </div>
            </div>
            {open && (
                <StyleDialog
                    styles={styles}
                    value={value}
                    close={() => setOpen(false)}
                    choose={(id) => change(id)}
                />
            )}
        </section>
    )
}

function StyleDialog({
    styles,
    value,
    close,
    choose,
}: {
    styles: CreateData['styles']
    value: string | null
    close: () => void
    choose: (id: string | null) => void
}) {
    const dialog = useRef<HTMLDialogElement>(null)
    const [shelf, setShelf] = useState('all')
    const [query, setQuery] = useState('')
    // Mounted only while open. close() returns focus to the opener before this unmounts.
    useEffect(() => {
        const d = dialog.current
        if (d && !d.open) d.showModal()
        d?.querySelector<HTMLInputElement>('input[type="search"]')?.focus()
    }, [])
    const dismiss = () => dialog.current?.close()
    const pick = (id: string | null) => {
        choose(id)
        dismiss()
    }
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const shown = styles.styles.filter(
        (s) =>
            (shelf === 'all' || s.collection === shelf) &&
            words.every((w) => haystack(s).includes(w)),
    )
    return (
        <dialog
            ref={dialog}
            className="create-style-dialog"
            aria-labelledby="style-dialog-heading"
            onClose={close}
            // Light dismiss where closedby is supported, and a backdrop click elsewhere.
            {...{ closedby: 'any' }}
            onClick={(e) => e.target === dialog.current && dismiss()}
        >
            <div className="create-style-top">
                <h2 id="style-dialog-heading">Choose a video style</h2>
                <button type="button" className="create-icon" aria-label="Close" onClick={dismiss}>
                    <X size={18} />
                </button>
                <label className="create-style-search">
                    <Search size={16} aria-hidden="true" />
                    <input
                        type="search"
                        placeholder="Search styles, topics or channels"
                        aria-label="Search styles"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                    />
                </label>
                <div className="create-style-shelves" role="group" aria-label="Collections">
                    {[{ id: 'all', title: 'All' }, ...styles.collections].map((c) => (
                        <button
                            key={c.id}
                            type="button"
                            aria-pressed={shelf === c.id}
                            onClick={() => setShelf(c.id)}
                        >
                            {c.title}
                        </button>
                    ))}
                </div>
            </div>
            <ul className="create-style-grid">
                {shelf === 'all' && words.length === 0 && (
                    <li>
                        <button type="button" aria-pressed={value === null} onClick={() => pick(null)}>
                            <span className="create-style-auto" aria-hidden="true">
                                <Sparkles size={28} />
                            </span>
                            <strong>Auto</strong>
                            <small>The AI picks the style that suits your topic.</small>
                            {value === null && <Check className="create-style-tick" size={16} aria-hidden="true" />}
                        </button>
                    </li>
                )}
                {shown.map((s) => (
                    <li key={s.id}>
                        <button type="button" aria-pressed={value === s.id} onClick={() => pick(s.id)}>
                            <img src={s.image} alt="" loading="lazy" width={180} height={320} />
                            <strong>{s.title}</strong>
                            <small>{s.inspired_by ? `Inspired by ${s.inspired_by}` : s.tagline}</small>
                            {value === s.id && <Check className="create-style-tick" size={16} aria-hidden="true" />}
                        </button>
                    </li>
                ))}
            </ul>
            {shown.length === 0 && <p className="create-style-none">No style matches “{query.trim()}”.</p>}
            <p className="create-style-credit">
                Styles and preview frames from{' '}
                <a href={styles.source} target="_blank" rel="noreferrer">
                    explainer-video
                </a>{' '}
                (MIT). Channel names show what inspired a style; they are not endorsements.
            </p>
        </dialog>
    )
}

const haystack = (s: Style) =>
    [s.title, s.tagline, s.inspired_by ?? '', ...s.best_for].join(' ').toLowerCase()
