import { ArrowRight } from 'lucide-react'
import { AskAi, VoicePicker } from './Ai'
import { Problem, Progress } from './parts'
import { active, type StepProps } from './types'

/** Step 4: the video is drawn and voiced. Counts come from the worker. */
export function Generate({
    data,
    film,
    act,
    busy,
    go,
    ai,
    ask,
    narration,
}: StepProps) {
    const job = film.job?.kind === 'video' ? film.job : null
    const working = active(film.job)
    const approved = film.approved !== null && film.approved === film.version
    const cover = film.previews[0]?.url
    const current = film.video && !film.video.stale
    return (
        <div className="create-generate">
            {cover && (
                <img src={cover} alt="First shot" width={540} height={960} />
            )}
            <div>
                {job && working ? (
                    <Progress
                        job={job}
                        title="Making the video"
                        note="This takes several minutes. You can leave this page and come back."
                        cancel={() => act('cancel')}
                        busy={busy}
                    />
                ) : !approved ? (
                    <section className="create-empty">
                        <h2>Approve the preview first</h2>
                        <p>The draft changed since the last approval.</p>
                        <button
                            type="button"
                            className="primary"
                            onClick={() => go('preview')}
                        >
                            Go to preview
                        </button>
                    </section>
                ) : (
                    <>
                        {job?.state === 'failed' && (
                            <Problem>{job.error ?? 'The video failed.'}</Problem>
                        )}
                        <section className="create-empty">
                            <h2>
                                {job?.state === 'failed'
                                    ? 'The video was not finished'
                                    : job?.state === 'cancelled'
                                      ? 'The video was cancelled'
                                      : current
                                        ? 'The video is ready'
                                        : 'Ready to make the video'}
                            </h2>
                            <p>
                                {job?.state === 'failed' ||
                                job?.state === 'cancelled'
                                    ? 'Your draft and preview are kept.'
                                    : current
                                      ? 'Watch it, download it and copy the post text.'
                                      : 'The preview is approved.'}
                            </p>
                            {current && (!job || job.state === 'succeeded') ? (
                                <button
                                    type="button"
                                    className="primary"
                                    onClick={() => go('publish')}
                                >
                                    Go to publish
                                    <ArrowRight size={17} aria-hidden="true" />
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    className="primary"
                                    disabled={busy || working}
                                    onClick={() =>
                                        act('video', {
                                            voice: narration.voice,
                                            voice_model: narration.model,
                                        })
                                    }
                                >
                                    {job?.state === 'failed'
                                        ? 'Try again'
                                        : 'Make the video'}
                                </button>
                            )}
                        </section>
                    </>
                )}
                {!(job && working) && (
                    <>
                        <VoicePicker
                            data={data}
                            narration={narration}
                            disabled={busy || working}
                        />
                        {approved && (
                            <AskAi
                                task="voice"
                                note={
                                    narration.voice === 'elevenlabs' &&
                                    /v[34]$/.test(narration.model)
                                        ? current
                                            ? 'Make the video again to hear the new directions.'
                                            : undefined
                                        : 'Only ElevenLabs v3 and v4 follow voice directions.'
                                }
                                {...{ data, film, act, busy, ai, ask }}
                            />
                        )}
                    </>
                )}
            </div>
        </div>
    )
}
