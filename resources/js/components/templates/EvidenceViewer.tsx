import { Captions, Film, Mic, ScanText } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import '../../../css/evidence.css'

/** evidence.v1 as returned by GET /v1/clone/{id} while analysis input is needed. */
export interface Evidence {
    schema: 'evidence.v1'
    media: { duration_ms: number; width: number; height: number; fps: number }
    scenes: { id: string; start_ms: number; end_ms: number; evidence: string[] }[]
    cuts: { id: string; at_ms: number; score: number }[]
    frames: { id: string; at_ms: number }[]
    audio: {
        status: 'measured' | 'silent' | 'absent'
        voice: { id: string; start_ms: number; end_ms: number }[]
        silences: { start_ms: number; end_ms: number }[]
        onsets_ms: number[]
        note: string | null
    }
    ocr: {
        status: string
        reason: string | null
        engine: string | null
        items: { id: string; at_ms: number; text: string }[]
    }
    transcript: {
        status: string
        reason: string | null
        engine: string | null
        basis: string
        segments: { id: string; start_ms: number; end_ms: number; language: string; text: string }[]
    }
    language: { detected: string; requires_choice: boolean }
    evidence: { id: string; kind: string; at_ms: number; basis: string }[]
    unavailable: { group: string; reason: string; remedy: string }[]
}

export const clock = (ms: number) => {
    const s = ms / 1000
    return Math.floor(s / 60) + ':' + (s % 60).toFixed(1).padStart(4, '0')
}

const languages: Record<string, string> = {
    en: 'English',
    ms: 'Bahasa Melayu',
    mixed: 'Mixed English and Malay',
    unsupported: 'Unsupported language',
    unknown: 'Speech without transcript',
    none: 'No speech',
}
const transcriptState: Record<string, string> = {
    measured: 'Measured locally',
    fixture: 'Simulated fixture',
    imported: 'Imported by owner',
    unavailable: 'Unavailable · no permitted local engine',
    not_applicable: 'Not applicable',
}
const ocrState: Record<string, string> = {
    measured: 'Measured locally',
    fixture: 'Simulated fixture',
    unavailable: 'Unavailable',
}
const audioState = { measured: 'Measured', silent: 'Silent track', absent: 'No audio stream' }

/** Captions from the transcript so the private player has synchronous text. */
function useCaptions(segments: Evidence['transcript']['segments']) {
    const url = useMemo(() => {
        if (!segments.length) return ''
        const t = (ms: number) => new Date(ms).toISOString().slice(11, 23)
        const body = segments
            .map((s) => `${t(s.start_ms)} --> ${t(s.end_ms)}\n${s.text.replace(/-->/g, '→')}`)
            .join('\n\n')
        return URL.createObjectURL(new Blob(['WEBVTT\n\n' + body + '\n'], { type: 'text/vtt' }))
    }, [segments])
    useEffect(
        () => () => {
            if (url) URL.revokeObjectURL(url)
        },
        [url],
    )
    return url
}

/**
 * Measured evidence beside a private player. Selecting a scene or transcript line seeks the player
 * to its start. The scene that is playing stays marked as current.
 */
export function EvidenceViewer({ data, src }: { data: Evidence; src: string }) {
    const player = useRef<HTMLVideoElement>(null)
    const [selected, select] = useState(data.scenes[0]?.id ?? '')
    const [now, setNow] = useState(0)
    const captions = useCaptions(data.transcript.segments)
    const playing = data.scenes.find((s) => now >= s.start_ms && now < s.end_ms)?.id
    const seek = (ms: number, scene?: string) => {
        if (scene) select(scene)
        const video = player.current
        if (!video) return
        video.currentTime = ms / 1000
        setNow(ms)
    }
    const index = data.scenes.findIndex((s) => s.id === (playing ?? selected))
    const caption = data.transcript.segments[0]?.language
    return (
        <section className="evidence-viewer" aria-label="Measured evidence">
            <div className="evidence-player">
                <video
                    ref={player}
                    controls
                    preload="metadata"
                    playsInline
                    src={src}
                    onTimeUpdate={(e) => setNow(Math.round(e.currentTarget.currentTime * 1000))}
                    onSeeked={(e) => setNow(Math.round(e.currentTarget.currentTime * 1000))}
                >
                    {captions && (
                        <track kind="captions" src={captions} srcLang={caption === 'ms' ? 'ms' : 'en'} label="Transcript" default />
                    )}
                </video>
                <p className="evidence-now" aria-live="polite">
                    Scene {index + 1} of {data.scenes.length} · {clock(now)}
                </p>
            </div>
            <dl className="evidence-facts">
                <div>
                    <dt><Film size={14} aria-hidden /> Picture</dt>
                    <dd>
                        {clock(data.media.duration_ms)} · {data.media.width} × {data.media.height} · {data.media.fps} fps ·{' '}
                        {data.cuts.length} cuts
                    </dd>
                </div>
                <div>
                    <dt><Mic size={14} aria-hidden /> Audio</dt>
                    <dd>
                        {audioState[data.audio.status]}
                        {data.audio.status === 'measured' &&
                            ` · ${data.audio.voice.length} voice spans · ${data.audio.onsets_ms.length} onsets`}
                    </dd>
                </div>
                <div>
                    <dt><Captions size={14} aria-hidden /> Transcript</dt>
                    <dd data-status={data.transcript.status}>
                        {transcriptState[data.transcript.status] ?? data.transcript.status} · {languages[data.language.detected] ?? data.language.detected}
                    </dd>
                </div>
                <div>
                    <dt><ScanText size={14} aria-hidden /> On-screen text</dt>
                    <dd data-status={data.ocr.status}>
                        {ocrState[data.ocr.status] ?? data.ocr.status}
                        {data.ocr.status !== 'unavailable' && ` · ${data.ocr.items.length} found`}
                    </dd>
                </div>
            </dl>
            {data.unavailable.length > 0 && (
                <ul className="evidence-gaps">
                    {data.unavailable.map((u) => (
                        <li key={u.group}>
                            <b>{u.group === 'ocr' ? 'On-screen text' : u.group[0].toUpperCase() + u.group.slice(1)} unavailable.</b> {u.remedy}
                        </li>
                    ))}
                </ul>
            )}
            <h3 id="evidence-scenes">Scenes</h3>
            <ol className="evidence-scenes" aria-labelledby="evidence-scenes">
                {data.scenes.map((scene, i) => {
                    const ocr = data.ocr.items.filter((o) => o.at_ms >= scene.start_ms && o.at_ms < scene.end_ms)
                    return (
                        <li key={scene.id}>
                            <button
                                type="button"
                                aria-current={selected === scene.id ? 'true' : undefined}
                                data-playing={playing === scene.id || undefined}
                                data-start={scene.start_ms}
                                onClick={() => seek(scene.start_ms, scene.id)}
                            >
                                <span className="evidence-index">{i + 1}</span>
                                <span>
                                    <span className="evidence-time">
                                        {clock(scene.start_ms)}–{clock(scene.end_ms)}
                                    </span>
                                    <small>
                                        {((scene.end_ms - scene.start_ms) / 1000).toFixed(1)} s · {scene.evidence.join(', ')}
                                        {ocr.length > 0 && ' · text “' + ocr.map((o) => o.text).join(' ') + '”'}
                                    </small>
                                </span>
                            </button>
                        </li>
                    )
                })}
            </ol>
            {data.transcript.segments.length > 0 && (
                <>
                    <h3 id="evidence-lines">Transcript</h3>
                    <ol className="evidence-lines" aria-labelledby="evidence-lines">
                        {data.transcript.segments.map((s) => (
                            <li key={s.id}>
                                <button type="button" onClick={() => seek(s.start_ms)}>
                                    <span className="evidence-time">{clock(s.start_ms)}</span>
                                    <span lang={s.language === 'other' ? undefined : s.language}>{s.text}</span>
                                    <small>{s.language}</small>
                                </button>
                            </li>
                        ))}
                    </ol>
                </>
            )}
        </section>
    )
}
