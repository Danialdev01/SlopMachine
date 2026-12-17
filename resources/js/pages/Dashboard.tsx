import {
    ArrowRight,
    BookOpen,
    PanelsTopLeft,
    Clapperboard,
    CalendarDays,
} from 'lucide-react'
import { Platform, Schedule, TemplateCards, VideoCards } from '../Cards'
import { useStudio } from '../context'
import { demoSource, platforms, recent } from '../data'
import { Figures } from '../Figures'
import { Chart, Metrics } from '../Performance'
import { Runs } from '../Runs'
import { Evidence } from './Analytics'

type Reporting = {
    period: number
    metric: number
    setMetric: (n: number) => void
}

function DemoPerformance({ period, metric, setMetric }: Reporting) {
    const { page } = useStudio()
    return (
        <>
            <Metrics period={period} metric={metric} select={setMetric} />
            <div className={page === 'Overview' ? 'middle' : ''}>
                <Chart period={period} metric={metric} />
                {page === 'Overview' && <Schedule />}
            </div>
        </>
    )
}

export function NoLiveData({ children }: { children: string }) {
    const { go } = useStudio()
    return (
        <section className="panel empty">
            {children}{' '}
            <button onClick={() => go('Settings')}>
                Show demo data in Settings
            </button>
        </section>
    )
}

export function Overview(props: Reporting) {
    const { demo, drafts, films, figures, go } = useStudio()
    return (
        <>
            <section className="shortcuts" aria-label="Production shortcuts">
                {(
                    [
                        ['Research', BookOpen, 'Gather ideas'],
                        ['Templates', PanelsTopLeft, 'Choose a template'],
                        ['Videos', Clapperboard, 'Manage videos'],
                        ['Calendar', CalendarDays, 'Review schedule'],
                    ] as const
                ).map(([target, Icon, label]) => (
                    <button key={target} onClick={() => go(target)}>
                        <Icon size={18} />
                        {label}
                        <ArrowRight size={15} />
                    </button>
                ))}
            </section>
            <div className="spread recent">
                <h2>Studio performance</h2>
                <button className="link" onClick={() => go('Analytics')}>
                    Analytics <ArrowRight size={16} />
                </button>
            </div>
            {demo ? (
                <DemoPerformance {...props} />
            ) : (
                <Figures figures={figures} />
            )}
            {!demo && drafts.length + films.length === 0 ? (
                <section>
                    <div className="spread recent">
                        <h2>Start with a template</h2>
                    </div>
                    <TemplateCards />
                </section>
            ) : (
                <section>
                    <div className="spread recent">
                        <h2>Recent videos</h2>
                        <button className="link" onClick={() => go('Videos')}>
                            View all <ArrowRight size={16} />
                        </button>
                    </div>
                    <VideoCards
                        films={films}
                        items={[...drafts, ...(demo ? recent : [])].slice(
                            0,
                            4 - films.length,
                        )}
                    />
                </section>
            )}
            <Runs />
        </>
    )
}

export function Analytics(props: Reporting) {
    const { demo, figures, analytics } = useStudio()
    return (
        <>
            {demo ? (
                <>
                    <DemoPerformance {...props} />
                    <section className="panel list">
                        <h2>Views by platform</h2>
                        {platforms.map((name, i) => (
                            <div key={name} className="row">
                                <Platform name={name} />
                                {name}
                                <b>{[45, 32, 23][i]}%</b>
                            </div>
                        ))}
                        <small>
                            {demoSource}. Select a metric above to explore its
                            daily values. Recorded evidence follows below.
                        </small>
                    </section>
                </>
            ) : (
                <Figures figures={figures} />
            )}
            {analytics && <Evidence data={analytics} />}
        </>
    )
}

