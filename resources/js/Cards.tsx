import { Link } from '@inertiajs/react'
import { ArrowRight, Clock3, Eye, FileVideo } from 'lucide-react'
import { FaInstagram, FaTiktok, FaYoutube } from 'react-icons/fa6'
import { stepNames, type FilmCard } from './components/create/types'
import { useStudio } from './context'
import { demoSource, platforms, upcoming } from './data'
import type { Item } from './types'

const exampleImages = [0, 1, 2, 5, 7]

export function Platform({ name }: { name: string }) {
    const Icon = [FaYoutube, FaTiktok, FaInstagram][platforms.indexOf(name)]
    return Icon ? <Icon aria-label={name} className={name} size={16} /> : null
}

export function Cover({ item }: { item: Item }) {
    const n = item.image
    return (
        <div
            className="cover"
            style={
                n === undefined
                    ? {}
                    : {
                          backgroundPosition:
                              (n % 2) * 100 +
                              '% ' +
                              (Math.floor(n / 2) * 100) / 3 +
                              '%',
                          backgroundImage: 'url(/images/examples.png)',
                      }
            }
        >
            {n === undefined ? (
                <FileVideo />
            ) : (
                item.duration && <span>{item.duration}</span>
            )}
        </div>
    )
}

function status(v: Item) {
    if (v.views)
        return (
            <>
                <Eye size={14} />
                {v.views}
            </>
        )
    if (v.time) return 'Scheduled'
    return v.archived_at ? 'Archived' : 'Draft'
}

function filmStatus(film: FilmCard) {
    if (film.busy) return 'Working'
    return film.step === 'publish' ? 'Ready' : stepNames[film.step]
}

/** Films open where the owner left off. Other cards open their details. */
export function VideoCards({
    items,
    films = [],
}: {
    items: Item[]
    films?: FilmCard[]
}) {
    const { open, pagePaths } = useStudio()
    return items.length + films.length ? (
        <div className="cards">
            {films.map((film) => (
                <Link
                    className="video"
                    key={film.id}
                    href={pagePaths.Create + '/' + film.id}
                >
                    <div
                        className="cover"
                        style={
                            film.image
                                ? {
                                      backgroundImage: `url(${film.image})`,
                                      backgroundPosition: 'center',
                                      backgroundSize: 'cover',
                                  }
                                : {}
                        }
                    >
                        {!film.image && <FileVideo />}
                    </div>
                    <strong>{film.title}</strong>
                    <span className="meta">
                        {film.step === 'publish' ? 'Video' : 'Draft'}
                        <em /> {filmStatus(film)}
                    </span>
                </Link>
            ))}
            {items.map((v) => (
                <button
                    className="video"
                    key={v.id ? 'd' + v.id : v.title}
                    onClick={() => open(v)}
                >
                    <Cover item={v} />
                    <strong>{v.title}</strong>
                    <span className="meta">
                        <Platform name={v.platform} />
                        {v.platform}
                        <em /> {status(v)}
                        {!v.id && <small className="example">Example</small>}
                    </span>
                </button>
            ))}
        </div>
    ) : (
        <div className="panel empty">
            No videos found. Create a draft or change your filters.
        </div>
    )
}

/** Server-owned template catalogue. Choosing one starts a new video with that format as the idea. */
export function TemplateCards() {
    const { formats, pagePaths } = useStudio()
    return (
        <div className="cards template-cards">
            {formats.map((title, i) => (
                <Link
                    className="video"
                    key={title}
                    href={
                        pagePaths.Create + '?about=' + encodeURIComponent(title)
                    }
                >
                    <Cover
                        item={{
                            image: exampleImages[i],
                            title,
                            format: title,
                            platform: '',
                        }}
                    />
                    <strong>{title}</strong>
                    <span className="meta">
                        Use template <ArrowRight size={15} />
                    </span>
                </Link>
            ))}
        </div>
    )
}

export function Schedule() {
    const { page, go, open } = useStudio()
    const calendar = page === 'Calendar'
    return (
        <section className="panel schedule">
            <div className="spread">
                <h2>{calendar ? 'December 2026 · MYT' : 'Up next'}</h2>
                {!calendar && (
                    <button className="link" onClick={() => go('Calendar')}>
                        Calendar <ArrowRight size={15} />
                    </button>
                )}
            </div>
            {upcoming.slice(0, calendar ? 4 : 3).map((item) => (
                <button
                    className="scheduled"
                    key={item.title}
                    onClick={() => open(item)}
                >
                    <Cover item={item} />
                    <span>
                        <strong>{item.title}</strong>
                        <small>
                            <Clock3 size={13} />
                            {item.time}
                        </small>
                    </span>
                    <Platform name={item.platform} />
                </button>
            ))}
            <small className="source">{demoSource}</small>
        </section>
    )
}
