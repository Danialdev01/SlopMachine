import { useState } from 'react'
import { planApi } from '../../planApi'
import { EvidenceViewer, type Evidence } from './EvidenceViewer'

export type { Evidence }

/**
 * Clone evidence while analysis input is needed: the evidence viewer, an explicit output-language
 * choice when the speech is mixed or uncertain, a timestamped transcript import, the owner-run
 * analysis prompt and the validated analysis import.
 */
export function CloneEvidenceViewer({
    data,
    src,
    send,
    busy,
    external,
    statusUrl,
    query,
    actions,
    language,
}: {
    data: Evidence
    src: string
    send: (action: string, payload: Record<string, unknown>) => void
    busy: boolean
    external: boolean
    statusUrl: string
    query: string
    actions: string[]
    language: string
}) {
    const [analysis, setAnalysis] = useState('')
    const [segments, setSegments] = useState('')
    const [cueLanguage, setCueLanguage] = useState('en')
    const [prompt, setPrompt] = useState('')
    const [error, setError] = useState('')
    function importAnalysis() {
        // Sent as text: the server's contract parser reports malformed JSON itself.
        setError('')
        send('import', { analysis })
    }
    function importTranscript() {
        const text = segments.trim()
        setError('')
        if (text.startsWith('[')) {
            try {
                send('transcript', { segments: JSON.parse(text) })
            } catch {
                setError('Enter valid JSON segments or WebVTT text.')
            }
        } else send('transcript', { segments: { format: 'webvtt', language: cueLanguage, text } })
    }
    async function loadPrompt() {
        try {
            const result = await planApi<{ prompt: string }>(statusUrl + '/prompt' + query)
            setPrompt(result.prompt)
        } catch (err) {
            setError((err as Error).message)
        }
    }
    return (
        <section className="clone-evidence">
            <h3>Measured evidence</h3>
            <EvidenceViewer data={data} src={src} />
            {actions.includes('language') && (
                <fieldset className="clone-language">
                    <legend>Output language</legend>
                    <p>
                        {data.language.requires_choice && language === 'auto'
                            ? 'The speech is mixed, unsupported or uncertain. Choose the language of the new video.'
                            : 'The transcript language stays as measured. The new video uses the language chosen here.'}
                    </p>
                    <div className="clone-options" role="group" aria-label="Output language">
                        {[
                            ['en', 'English'],
                            ['ms', 'Bahasa Melayu'],
                        ].map(([code, label]) => (
                            <button
                                type="button"
                                key={code}
                                aria-pressed={language === code}
                                disabled={busy}
                                onClick={() => send('language', { language: code })}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </fieldset>
            )}
            {data.audio.status !== 'absent' && (
                <details>
                    <summary>Import timestamped transcript</summary>
                    <label>
                        JSON segments or WebVTT / SRT cues
                        <textarea
                            rows={4}
                            placeholder={'WEBVTT\n\n00:00:00.500 --> 00:00:02.000\nKenapa ais terapung?'}
                            value={segments}
                            onChange={(e) => setSegments(e.target.value)}
                        />
                    </label>
                    <label>
                        Cue language
                        <select value={cueLanguage} onChange={(e) => setCueLanguage(e.target.value)}>
                            <option value="en">English</option>
                            <option value="ms">Bahasa Melayu</option>
                            <option value="other">Other</option>
                        </select>
                    </label>
                    <button type="button" disabled={busy || !segments.trim()} onClick={importTranscript}>
                        Save transcript
                    </button>
                </details>
            )}
            <h3>Interpretation</h3>
            <p>
                {external
                    ? 'Run the prompt in your own signed-in session. It carries text evidence only, so leave visual fields null.'
                    : 'Keep this material private. Write the analysis yourself after reviewing the player.'}{' '}
                The studio validates every field against the measurements before building a template.
            </p>
            <details onToggle={(e) => (e.currentTarget.open && !prompt ? void loadPrompt() : undefined)}>
                <summary>Analysis prompt and JSON Schema</summary>
                <pre>{prompt || 'Loading…'}</pre>
            </details>
            <label>
                Analysis JSON
                <textarea rows={6} value={analysis} onChange={(e) => setAnalysis(e.target.value)} />
            </label>
            {error && <p role="alert">{error}</p>}
            <button type="button" className="primary" disabled={busy || !analysis.trim()} onClick={importAnalysis}>
                Validate and build template
            </button>
        </section>
    )
}
