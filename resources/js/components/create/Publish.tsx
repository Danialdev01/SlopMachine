import { Download } from 'lucide-react'
import { AskAi } from './Ai'
import { CopyButton } from './parts'
import { clock, type StepProps } from './types'

/** Step 5: watch, download and copy the post text. Posting itself is done by hand for now. */
export function Publish({
    data,
    film,
    act,
    busy,
    go,
    ai,
    ask,
}: StepProps) {
    const { video, plan } = film
    if (!video) return null
    const text: [string, string][] = plan
        ? [
              ['Title', plan.title],
              ['Caption', plan.caption],
              ['Hashtags', plan.hashtags.join(' ')],
          ]
        : []
    return (
        <div className="create-publish">
            <video
                key={video.url}
                src={video.url}
                poster={video.cover}
                controls
                playsInline
                preload="metadata"
                aria-label={film.title}
            />
            <div>
                {video.stale && (
                    <div className="create-stale">
                        <p>The draft changed after this video was made.</p>
                        <button
                            type="button"
                            className="create-button"
                            onClick={() => go('preview')}
                        >
                            Make a new one
                        </button>
                    </div>
                )}
                <section className="create-download">
                    <h2>Your video is ready</h2>
                    <p>
                        {clock(video.duration_ms / 1000)} long, 1080 × 1920.
                        Voice: {video.voice}.
                    </p>
                    <a className="primary" href={video.download} download>
                        <Download size={17} aria-hidden="true" />
                        Download video
                    </a>
                </section>
                <dl className="create-text-list">
                    {text
                        .filter(([, value]) => value)
                        .map(([label, value]) => (
                            <div key={label}>
                                <dt>{label}</dt>
                                <dd>{value}</dd>
                                <CopyButton
                                    text={value}
                                    label={'Copy ' + label.toLowerCase()}
                                />
                            </div>
                        ))}
                </dl>
                {plan && (
                    <AskAi
                        task="post"
                        {...{ data, film, act, busy, ai, ask }}
                    />
                )}
                <section className="create-later">
                    <h3>Direct publishing is coming soon</h3>
                    <p>
                        Posting to YouTube, TikTok and Instagram from here does
                        not work yet. Download the video and post it yourself.
                    </p>
                </section>
            </div>
        </div>
    )
}
