import { useState } from 'react'
import {
    Eye,
    Heart,
    Users,
    Share2,
    ArrowUpRight,
    ChevronDown,
} from 'lucide-react'
import { demoAsOf, demoSource } from './data'

const series = [
    [
        12, 15, 13, 17, 14, 19, 26, 25, 21, 24, 22, 31, 36, 32, 29, 33, 39, 35,
        40, 38, 45, 51, 44, 42, 48, 46, 53, 57, 54, 64,
    ],
    [
        10, 8, 12, 17, 14, 13, 19, 23, 19, 17, 27, 23, 25, 32, 28, 34, 31, 29,
        34, 41, 35, 34, 37, 46, 42, 49, 52, 47, 56, 59,
    ],
    [
        8, 10, 12, 9, 15, 13, 21, 18, 17, 22, 21, 25, 31, 26, 29, 37, 33, 30,
        39, 34, 37, 42, 39, 47, 52, 45, 46, 53, 49, 57,
    ],
    [
        15, 12, 13, 18, 16, 23, 18, 16, 25, 24, 29, 27, 31, 26, 34, 39, 36, 29,
        31, 41, 45, 39, 41, 48, 44, 51, 49, 55, 58, 54,
    ],
]
const labels = ['Total views', 'Likes', 'New followers', 'Shares']
const icons = [Eye, Heart, Users, Share2]
const totals = [
    [348200, 23610, 3670, 2480],
    [1280000, 86400, 12500, 8920],
    [3460000, 215000, 31800, 21600],
]
const changes = [
    [14.6, 9.4, 11.2, 6.5],
    [24.8, 18.2, 12.6, 8.4],
    [42.3, 32.5, 19.8, 14.2],
]
const compact = new Intl.NumberFormat('en', {
    notation: 'compact',
    maximumFractionDigits: 3,
})
const full = new Intl.NumberFormat('en')
function line(points: number[], max: number) {
    const y = (i: number) => 100 - (points[i] * 100) / max,
        step = 600 / (points.length - 1)
    let path = 'M0 ' + y(0)
    for (let i = 1; i < points.length; i++) {
        const mid = (i - 0.5) * step
        path +=
            ' C' +
            mid +
            ' ' +
            y(i - 1) +
            ' ' +
            mid +
            ' ' +
            y(i) +
            ' ' +
            i * step +
            ' ' +
            y(i)
    }
    return path
}
function values(metric: number, period: number, platform: number) {
    const days = [7, 30, 90][period]
    const weights = Array.from({ length: days }, (_, i) => {
        const j = days === 90 ? Math.floor(i / 3) : i + 30 - days
        return (
            series[metric][j] +
            (days === 90 ? Math.sin(i * 3) * 4 : 0) +
            (platform ? Math.cos(i * platform) * 4 : 0)
        )
    })
    const sum = weights.reduce((a, b) => a + b)
    const total = totals[period][metric] * [1, 0.45, 0.32, 0.23][platform]
    return weights.map((w) => Math.round((w * total) / sum))
}
export function Metrics({
    period,
    metric,
    select,
}: {
    period: number
    metric: number
    select: (n: number) => void
}) {
    return (
        <section className="metrics" aria-label="Demo statistics">
            {labels.map((name, i) => {
                const Icon = icons[i],
                    data = values(i, period, 0)
                return (
                    <button
                        className="metric panel"
                        key={name}
                        onClick={() => select(i)}
                        aria-pressed={metric === i}
                    >
                        <span className="row">
                            <Icon size={17} />
                            {name}
                        </span>
                        <strong>{compact.format(totals[period][i])}</strong>
                        <span className="positive">
                            <ArrowUpRight size={15} />
                            {changes[period][i]}%
                        </span>
                        <small className="source">Example · {demoAsOf}</small>
                        <svg
                            aria-hidden="true"
                            viewBox="0 0 600 100"
                            preserveAspectRatio="none"
                        >
                            <defs>
                                <linearGradient id={'spark' + i} x2="0" y2="1">
                                    <stop
                                        stopColor="#b9eb63"
                                        stopOpacity=".55"
                                    />
                                    <stop
                                        offset="1"
                                        stopColor="#b9eb63"
                                        stopOpacity="0"
                                    />
                                </linearGradient>
                            </defs>
                            <path
                                d={
                                    line(data, Math.max(...data) * 1.1) +
                                    ' L600 100 H0Z'
                                }
                                fill={'url(#spark' + i + ')'}
                            />
                            <path
                                d={line(data, Math.max(...data) * 1.1)}
                                stroke="#80b72a"
                                fill="none"
                                vectorEffect="non-scaling-stroke"
                                strokeWidth="1.7"
                            />
                        </svg>
                    </button>
                )
            })}
        </section>
    )
}
export function Chart({ period, metric }: { period: number; metric: number }) {
    const [platform, set] = useState(0),
        [hover, setHover] = useState<number>()
    const data = values(metric, period, platform)
    const days = data.length
    const magnitude = 10 ** Math.floor(Math.log10(Math.max(...data) / 4))
    const max = Math.ceil(Math.max(...data) / 4 / magnitude) * magnitude * 4
    const d = line(data, max)
    const date = (i: number) =>
        new Date(2026, 11, 13 - days + i).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
        })
    const idx = hover !== undefined && hover < days ? hover : undefined
    return (
        <section className="panel chart">
            <div className="spread">
                <h2>Performance</h2>
                <label className="select">
                    <select
                        aria-label="Chart platform"
                        value={platform}
                        onChange={(e) => set(Number(e.target.value))}
                    >
                        {[
                            'All platforms',
                            'YouTube',
                            'TikTok',
                            'Instagram',
                        ].map((x, i) => (
                            <option key={x} value={i}>
                                {x}
                            </option>
                        ))}
                    </select>
                    <ChevronDown size={14} />
                </label>
            </div>
            <div className="legend">
                <i />
                {labels[metric]}
                <small className="source">{demoSource}</small>
            </div>
            <div
                className="plot"
                tabIndex={0}
                role="slider"
                aria-label="Daily example data"
                aria-valuemin={1}
                aria-valuemax={days}
                aria-valuenow={(idx ?? days - 1) + 1}
                aria-valuetext={
                    date(idx ?? days - 1) +
                    ' ' +
                    full.format(data[idx ?? days - 1])
                }
                onKeyDown={(e) => {
                    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                        e.preventDefault()
                        setHover(
                            Math.max(
                                0,
                                Math.min(
                                    days - 1,
                                    (idx ?? days - 1) +
                                        (e.key === 'ArrowLeft' ? -1 : 1),
                                ),
                            ),
                        )
                    }
                }}
                onPointerMove={(e) => {
                    const r = e.currentTarget.getBoundingClientRect()
                    setHover(
                        Math.max(
                            0,
                            Math.min(
                                days - 1,
                                Math.round(
                                    ((e.clientX - r.left) / r.width) *
                                        (days - 1),
                                ),
                            ),
                        ),
                    )
                }}
                onBlur={() => setHover(undefined)}
                onPointerLeave={() => setHover(undefined)}
            >
                {[0, 1, 2, 3, 4].map((i) => (
                    <div
                        className="gridline"
                        key={i}
                        style={{ top: i * 25 + '%' }}
                    >
                        <span>{compact.format((max * (4 - i)) / 4)}</span>
                    </div>
                ))}
                <svg
                    viewBox="0 0 600 100"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                >
                    <defs>
                        <linearGradient id="area" x2="0" y2="1">
                            <stop stopColor="#c1f36a" stopOpacity=".7" />
                            <stop
                                offset="1"
                                stopColor="#c1f36a"
                                stopOpacity=".04"
                            />
                        </linearGradient>
                    </defs>
                    <path d={d + ' L600 100 H0Z'} fill="url(#area)" />
                    <path
                        d={d}
                        stroke="#83ba2d"
                        strokeWidth="2.6"
                        vectorEffect="non-scaling-stroke"
                        fill="none"
                    />
                </svg>
                {idx !== undefined && (
                    <div
                        className="cursor"
                        style={{ left: (idx / (days - 1)) * 100 + '%' }}
                    >
                        <b style={{ top: (1 - data[idx] / max) * 100 + '%' }} />
                        <output
                            style={idx > days / 2 ? { right: 8 } : { left: 8 }}
                        >
                            {date(idx)} · {full.format(data[idx])}
                        </output>
                    </div>
                )}
                <div className="axis">
                    {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                        <span key={i}>
                            {date(Math.round((i * (days - 1)) / 6))}
                        </span>
                    ))}
                </div>
            </div>
        </section>
    )
}
