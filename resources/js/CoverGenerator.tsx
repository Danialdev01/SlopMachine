import { useState, useId, type FormEvent } from 'react'
import { ImagePlus } from 'lucide-react'
import { useStudio } from './context'
import { planApi } from './planApi'
import '../css/cover.css'

type Quote = { id: string; digest: string; max_minor: number; currency: string }
export function CoverGenerator({
    revision,
    onReady,
}: {
    revision: string
    onReady: () => void
}) {
    return <CoverForm key={revision} revision={revision} onReady={onReady} />
}
function CoverForm({
    revision,
    onReady,
}: {
    revision: string
    onReady: () => void
}) {
    const { brand } = useStudio()
    const id = useId()
    const [quote, setQuote] = useState<Quote>()
    const [prompt, setPrompt] = useState('')
    const [message, setMessage] = useState('')
    const [working, setWorking] = useState(false)
    const [copied, setCopied] = useState(false)
    const base = { brand_id: brand.id }
    const path = '/v1/production-quotes/' + quote?.id
    async function perform(action: () => Promise<void>) {
        if (working) return
        setMessage('')
        setWorking(true)
        try {
            await action()
        } catch (err) {
            setMessage(err instanceof Error ? err.message : 'Try again.')
        } finally {
            setWorking(false)
        }
    }
    function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        data.set('brand_id', brand.id)
        void perform(async () => {
            await planApi(path + '/image', data)
            setQuote(undefined)
            setPrompt('')
            setMessage('Cover updated.')
            onReady()
        })
    }
    return (
        <details className="cover-generator">
            <summary>
                <ImagePlus size={16} /> AI cover
            </summary>
            <p>
                Use your own image tool. SlopMachine prepares a prompt and crops
                the image you bring back to 9:16.
            </p>
            {!quote ? (
                <button
                    disabled={working}
                    type="button"
                    onClick={() =>
                        perform(async () => {
                            setQuote(
                                await planApi<Quote>(
                                    '/v1/templates/' +
                                        revision +
                                        '/cover-quote',
                                    base,
                                ),
                            )
                            setCopied(false)
                        })
                    }
                >
                    Prepare cover
                </button>
            ) : (
                <>
                    {!prompt ? (
                        <>
                            <p>
                                Studio charge · {quote.currency}{' '}
                                {(quote.max_minor / 100).toFixed(2)}. Your image
                                tool may charge separately. This request expires
                                in one hour.
                            </p>
                            <button
                                type="button"
                                disabled={working}
                                onClick={() =>
                                    perform(async () => {
                                        const result = await planApi<{
                                            prompt: string
                                        }>(path + '/confirm', {
                                            ...base,
                                            provider: 'owner_handoff',
                                            max_minor: 0,
                                            digest: quote.digest,
                                        })
                                        setPrompt(result.prompt)
                                    })
                                }
                            >
                                Create prompt
                            </button>
                        </>
                    ) : (
                        <form onSubmit={submit}>
                            <label htmlFor={id + '-prompt'}>Cover prompt</label>
                            <textarea
                                readOnly
                                rows={5}
                                value={prompt}
                                id={id + '-prompt'}
                                onFocus={(e) => e.target.select()}
                            />
                            <button
                                type="button"
                                onClick={() =>
                                    perform(async () => {
                                        await navigator.clipboard.writeText(
                                            prompt,
                                        )
                                        setCopied(true)
                                    })
                                }
                            >
                                {copied ? 'Copied' : 'Copy prompt'}
                            </button>
                            <label htmlFor={id + '-image'}>
                                Portrait PNG or JPEG · 540 × 960 minimum, 8 MB
                                maximum
                            </label>
                            <input
                                type="file"
                                accept="image/png,image/jpeg"
                                name="image"
                                required
                                id={id + '-image'}
                            />
                            <label className="cover-rights">
                                <input type="checkbox" name="rights" required />{' '}
                                I have permission to use this image.
                            </label>
                            <button type="submit" disabled={working}>
                                Use as cover
                            </button>
                        </form>
                    )}
                    <button
                        type="button"
                        disabled={working}
                        onClick={() =>
                            perform(async () => {
                                try {
                                    await planApi(path + '/cancel', base)
                                } finally {
                                    setQuote(undefined)
                                    setPrompt('')
                                }
                            })
                        }
                    >
                        Cancel
                    </button>
                </>
            )}
            <div role="status">{working ? 'Working…' : message}</div>
        </details>
    )
}
