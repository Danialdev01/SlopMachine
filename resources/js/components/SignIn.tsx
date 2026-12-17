import { router } from '@inertiajs/react'
import { ArrowUpRight, Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useStudio } from '../context'
import { Modal } from '../DraftForm'
import { planApi } from '../planApi'

type Login = {
    id: string
    state: 'starting' | 'waiting' | 'checking' | 'done' | 'failed'
    link: string | null
    code: string | null
    message: string | null
}
type Reply = { login: Login }

/**
 * Sign in to one saved profile. The vendor's own CLI on the studio server makes the link and keeps the
 * login. Claude gives the owner a code to paste here; Codex shows a code to enter on ChatGPT.
 */
export function SignIn({
    id,
    label,
    codex,
    close,
    useToken,
}: {
    id: string
    label: string
    codex: boolean
    close: () => void
    /** Opens the form for a saved setup token instead. Claude only. */
    useToken?: () => void
}) {
    const { brand, notify } = useStudio()
    const [round, setRound] = useState(0)
    const [login, setLogin] = useState<Login>()
    const [problem, setProblem] = useState('')
    const [refused, setRefused] = useState('')
    const [opened, setOpened] = useState(false)
    const [sending, setSending] = useState(false)
    const [copied, setCopied] = useState('')
    const field = useRef<HTMLInputElement>(null)
    const finish = useRef(() => {})
    const vendor = codex ? 'ChatGPT' : 'Claude'
    const url = `/studio-connections/${id}/login`

    useEffect(() => {
        finish.current = () => {
            notify(`${label} is signed in to ${vendor}`)
            router.reload({ only: ['connectionsList'] })
            close()
        }
    })

    useEffect(() => {
        let stopped = false
        let attempt = ''
        let ended = false
        let timer: ReturnType<typeof setTimeout> | undefined
        const end = () =>
            void planApi(
                `${url}/${attempt}`,
                { brand_id: brand.id },
                'DELETE',
            ).catch(() => {})
        const show = (next: Login) => {
            setLogin(next)
            setProblem('')
            ended = next.state === 'done' || next.state === 'failed'
            if (next.state === 'done') finish.current()
            if (next.message && next.state === 'waiting')
                setRefused(next.message)
        }
        const read = async () => {
            clearTimeout(timer)
            if (!attempt || stopped || ended) return
            try {
                const { login } = await planApi<Reply>(`${url}/${attempt}`)
                if (stopped) return
                show(login)
            } catch (e) {
                if (stopped) return
                const status = (e as { status?: number }).status
                if (status && status < 500 && status !== 429) {
                    ended = true
                    setLogin(undefined)
                    setProblem('This sign-in was closed. Start again.')
                    return
                }
                setProblem('The studio cannot be reached. Trying again.')
            }
            if (!ended) timer = setTimeout(read, 1500)
        }
        // Phones pause timers while the vendor's page is open.
        const shown = () => {
            if (!document.hidden) void read()
        }
        // The delay lets a development double mount cancel before anything starts.
        const begin = setTimeout(async () => {
            try {
                const { login } = await planApi<Reply>(url, {
                    brand_id: brand.id,
                })
                attempt = login.id
                if (stopped) return end()
                show(login)
                timer = setTimeout(read, 600)
            } catch (e) {
                if (!stopped) setProblem((e as Error).message)
                ended = true
            }
        }, 0)
        document.addEventListener('visibilitychange', shown)
        return () => {
            stopped = true
            clearTimeout(begin)
            clearTimeout(timer)
            document.removeEventListener('visibilitychange', shown)
            if (attempt) end()
        }
    }, [url, brand.id, round])

    const again = () => {
        setLogin(undefined)
        setProblem('')
        setRefused('')
        setOpened(false)
        setCopied('')
        setRound((n) => n + 1)
    }
    const send = async (e: FormEvent) => {
        e.preventDefault()
        const code = field.current!.value
        setSending(true)
        setRefused('')
        try {
            const { login: next } = await planApi<Reply>(
                `${url}/${login!.id}`,
                { brand_id: brand.id, code },
            )
            setLogin(next)
            if (field.current) field.current.value = ''
        } catch (e) {
            setRefused((e as Error).message)
            field.current?.focus()
        } finally {
            setSending(false)
        }
    }
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(login!.code!)
            setCopied('Copied')
        } catch {
            setCopied('Select the code and copy it')
        }
    }

    const state = login?.state
    const failed = state === 'failed' || (!login && !!problem)
    const status = failed
        ? ''
        : !state || state === 'starting'
          ? `Getting a link from ${codex ? 'OpenAI' : 'Claude'}…`
          : state === 'checking'
            ? 'Checking with Claude…'
            : codex && state === 'waiting'
              ? 'Waiting for you to approve on ChatGPT…'
              : ''
    // Rendered on the body so the profile list's styles do not reach it.
    return createPortal(
        <Modal name={`Sign in to ${vendor}`} close={close} stay>
            <div className="sign-in">
                <p>
                    {codex ? 'Codex' : 'Claude Code'} on the studio server will
                    use your {vendor} plan for <strong>{label}</strong>.
                </p>
                {failed && (
                    <>
                        <p role="alert">{login?.message ?? problem}</p>
                        <button
                            type="button"
                            className="primary"
                            onClick={again}
                        >
                            Start again
                        </button>
                    </>
                )}
                {!failed && login?.link && (
                    <ol>
                        {codex && login.code && (
                            <li>
                                <h3>Copy this code</h3>
                                <div className="sign-in-code">
                                    <code>{login.code}</code>
                                    <button
                                        type="button"
                                        className="sign-in-button"
                                        onClick={copy}
                                    >
                                        {copied === 'Copied' ? (
                                            <Check
                                                size={15}
                                                aria-hidden="true"
                                            />
                                        ) : (
                                            <Copy
                                                size={15}
                                                aria-hidden="true"
                                            />
                                        )}
                                        Copy code
                                    </button>
                                </div>
                                <small aria-live="polite">
                                    {copied && copied !== 'Copied'
                                        ? copied
                                        : 'Never share it. Enter it only on the page below.'}
                                </small>
                            </li>
                        )}
                        <li>
                            <h3>
                                {codex
                                    ? 'Enter it on ChatGPT'
                                    : 'Approve access on Claude'}
                            </h3>
                            <a
                                className={
                                    opened && !codex ? 'sign-in-button' : 'primary'
                                }
                                href={login.link}
                                target="_blank"
                                rel="noreferrer"
                                onClick={() => setOpened(true)}
                            >
                                {opened ? 'Open the page again' : `Open ${vendor}`}
                                <ArrowUpRight size={16} aria-hidden="true" />
                                <span className="sr-only">(new tab)</span>
                            </a>
                            {codex && (
                                <small>
                                    Device code login must be on in ChatGPT,
                                    under Settings, Security.
                                </small>
                            )}
                        </li>
                        {!codex && (
                            <li>
                                <h3>Paste the code Claude gives you</h3>
                                <form onSubmit={send}>
                                    <input
                                        ref={field}
                                        name="code"
                                        aria-label="Code from Claude"
                                        autoComplete="off"
                                        autoCapitalize="off"
                                        spellCheck={false}
                                        maxLength={4096}
                                        required
                                        disabled={
                                            sending || state === 'checking'
                                        }
                                        aria-invalid={!!refused || undefined}
                                        aria-describedby="sign-in-code-note"
                                    />
                                    <button
                                        className="sign-in-button"
                                        disabled={
                                            sending || state === 'checking'
                                        }
                                    >
                                        Finish sign-in
                                    </button>
                                </form>
                                <small
                                    id="sign-in-code-note"
                                    role={refused ? 'alert' : undefined}
                                    className={
                                        refused ? 'service-error' : undefined
                                    }
                                >
                                    {refused ||
                                        'Copy all of it, including the # in the middle.'}
                                </small>
                            </li>
                        )}
                    </ol>
                )}
                <p className="sign-in-status" aria-live="polite">
                    {status}
                </p>
                {!failed && login && problem && <p role="alert">{problem}</p>}
                {useToken && (
                    <button type="button" className="link" onClick={useToken}>
                        Use a setup token instead
                    </button>
                )}
            </div>
        </Modal>,
        document.body,
    )
}
