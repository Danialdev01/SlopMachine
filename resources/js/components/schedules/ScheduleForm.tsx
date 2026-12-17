import { useId, useState } from 'react'
import type { CalendarData } from '../../pages/Calendar'

const PLATFORMS: Record<string, string> = {
    youtube: 'YouTube',
    tiktok: 'TikTok',
    instagram: 'Instagram',
    facebook: 'Facebook',
}

export function ScheduleForm({
    data,
    save,
}: {
    data: CalendarData
    save: (path: string, body: Record<string, unknown>) => void
}) {
    const [count, setCount] = useState(2)
    if (
        !data.revisions.length ||
        !(data.accounts.length + data.profiles.length)
    )
        return (
            <p>
                To start a schedule, approve a revision in{' '}
                <a href="/templates">Templates</a> and add a destination in{' '}
                <a href="/accounts">Accounts</a>.
            </p>
        )
    return (
        <form
            className="cal-form"
            onSubmit={(event) => {
                event.preventDefault()
                const f = new FormData(event.currentTarget)
                const targets = ['profile_id', 'account_id'].flatMap((field) =>
                    f.getAll(field).map((id) => ({ [field]: id })),
                )
                save('/v1/templates/' + f.get('revision') + '/schedules', {
                    name: f.get('name'),
                    timezone: f.get('timezone'),
                    generate_at: f.get('generate'),
                    publish_slots: f.getAll('publish'),
                    weekdays: f.getAll('days').map(Number),
                    daily_count: count,
                    weekly_count: f.get('weekly') ? Number(f.get('weekly')) : null,
                    mode: f.get('mode'),
                    targets,
                    notifications: {
                        in_app: f.has('notify_in_app'),
                        email: f.get('notify_email') || null,
                    },
                })
            }}
        >
            <label>
                Schedule name
                <input required name="name" maxLength={120} />
            </label>
            <label>
                Approved template
                <select name="revision">
                    {data.revisions.map((r) => (
                        <option value={r.id} key={r.id}>
                            {r.name}
                        </option>
                    ))}
                </select>
            </label>
            <label>
                Time zone
                <input
                    name="timezone"
                    required
                    defaultValue="Asia/Kuala_Lumpur"
                    list="cal-zones"
                />
            </label>
            <datalist id="cal-zones">
                {[
                    'UTC',
                    'Asia/Kuala_Lumpur',
                    'Europe/London',
                    'America/New_York',
                    Intl.DateTimeFormat().resolvedOptions().timeZone,
                ].map((z, i) => (
                    <option key={i}>{z}</option>
                ))}
            </datalist>
            <label>
                Start generation
                <input
                    required
                    type="time"
                    name="generate"
                    defaultValue="06:00"
                />
            </label>
            <label>
                Videos per day
                <select
                    value={count}
                    onChange={(e) => setCount(Number(e.target.value))}
                >
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                        <option key={i}>{i}</option>
                    ))}
                </select>
            </label>
            <label>
                Weekly limit (optional)
                <input
                    name="weekly"
                    type="text"
                    inputMode="numeric"
                    pattern="[1-9]|[1-3][0-9]|4[0-2]"
                    aria-describedby="cal-weekly-help"
                />
                <small id="cal-weekly-help">
                    At most this many releases from Monday to Sunday, 1–42.
                </small>
            </label>
            <label>
                Delivery mode
                <select name="mode" defaultValue="review">
                    <option value="draft">Draft only</option>
                    <option value="review">Review before publishing</option>
                    <option value="automatic">
                        Automatic where authorized
                    </option>
                </select>
            </label>
            {['12:00', '20:00', '21:00', '22:00', '23:00', '23:30']
                .slice(0, count)
                .map((time, i) => (
                    <label key={i}>
                        Publish video {i + 1}
                        <input
                            name="publish"
                            type="time"
                            required
                            defaultValue={time}
                        />
                    </label>
                ))}
            <fieldset>
                <legend>Repeat on</legend>
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(
                    (day, i) => (
                        <label key={day}>
                            <input
                                type="checkbox"
                                name="days"
                                value={i + 1}
                                defaultChecked
                            />
                            {day}
                        </label>
                    ),
                )}
            </fieldset>
            <fieldset>
                <legend>Destinations</legend>
                {[...data.accounts, ...data.profiles].map((a) => {
                    const manual = data.profiles.includes(a)
                    return (
                        <label key={a.id}>
                            <input
                                type="checkbox"
                                name={manual ? 'profile_id' : 'account_id'}
                                value={a.id}
                            />
                            {a.label} · {PLATFORMS[a.platform] ?? a.platform}
                            {manual ? ' (manual export)' : ''}
                        </label>
                    )
                })}
            </fieldset>
            <NotificationFields
                value={{ in_app: true, email: null }}
                emailEnabled={data.emailEnabled}
            />
            <button className="cal-primary">Create schedule</button>
        </form>
    )
}

export function NotificationFields({
    value,
    emailEnabled,
}: {
    value: { in_app: boolean; email: string | null }
    emailEnabled: boolean
}) {
    const help = useId()
    return (
        <fieldset>
            <legend>Failure notifications</legend>
            <label>
                <input
                    type="checkbox"
                    name="notify_in_app"
                    defaultChecked={value.in_app}
                />
                Show in studio activity
            </label>
            <label className="cal-email">
                Email address (optional)
                <input
                    type="email"
                    name="notify_email"
                    autoComplete="email"
                    maxLength={254}
                    defaultValue={value.email ?? ''}
                    aria-describedby={help}
                />
            </label>
            <small id={help}>
                {emailEnabled
                    ? 'Failures are also emailed to this address.'
                    : 'The address is saved, but email sending is switched off for this studio.'}
            </small>
        </fieldset>
    )
}
