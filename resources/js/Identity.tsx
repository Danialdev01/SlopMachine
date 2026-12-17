import { Head, router, useForm } from '@inertiajs/react'
import { LogOut } from 'lucide-react'
import type { Brand } from './types'

export function Logo() {
    return (
        <div className="brand">
            <svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true">
                <rect width="36" height="36" rx="11" fill="var(--lime)" />
                <path
                    d="M10 6h19l-5 8H5zm2 16h19l-5 8H7zM6 16h18l6 4H12z"
                    fill="currentColor"
                />
            </svg>
            SlopMachine
        </div>
    )
}

export function Login() {
    const form = useForm({ email: '', password: '' })
    return (
        <main className="login">
            <Head title="Sign in · SlopMachine" />
            <section className="panel list">
                <Logo />
                <h1>Sign in to your studio</h1>
                <form
                    method="post"
                    action="/login"
                    onSubmit={(e) => {
                        e.preventDefault()
                        form.post('/login', {
                            onFinish: () => form.reset('password'),
                        })
                    }}
                >
                    <label>
                        Email address
                        <input
                            name="email"
                            type="email"
                            autoComplete="username"
                            required
                            value={form.data.email}
                            onChange={(e) =>
                                form.setData('email', e.target.value)
                            }
                        />
                    </label>
                    <label>
                        Password
                        <input
                            name="password"
                            type="password"
                            autoComplete="current-password"
                            required
                            value={form.data.password}
                            onChange={(e) =>
                                form.setData('password', e.target.value)
                            }
                        />
                    </label>
                    {Object.values(form.errors).map((error) => (
                        <p key={error} role="alert">
                            {error}
                        </p>
                    ))}
                    <button className="primary" disabled={form.processing}>
                        {form.processing ? 'Signing in…' : 'Sign in'}
                    </button>
                </form>
            </section>
        </main>
    )
}

export function SignOut() {
    return (
        <button className="link signout" onClick={() => router.post('/logout')}>
            <LogOut size={16} />
            Sign out
        </button>
    )
}

export function BrandSettings({ brand }: { brand: Brand }) {
    const form = useForm({
        brand_id: brand.id,
        name: brand.name,
        locale: brand.locale,
        timezone: brand.timezone,
    })
    return (
        <form
            className="brand-form"
            onSubmit={(e) => {
                e.preventDefault()
                form.patch('/brand', { preserveScroll: true })
            }}
        >
            <label>
                Brand name
                <input
                    required
                    maxLength={120}
                    value={form.data.name}
                    onChange={(e) => form.setData('name', e.target.value)}
                />
            </label>
            <label>
                Content language
                <select
                    value={form.data.locale}
                    onChange={(e) => form.setData('locale', e.target.value)}
                >
                    <option value="ms">Bahasa Melayu</option>
                    <option value="en">English</option>
                </select>
            </label>
            <label>
                Time zone
                <select
                    value={form.data.timezone}
                    onChange={(e) => form.setData('timezone', e.target.value)}
                >
                    <option value="Asia/Kuala_Lumpur">Asia/Kuala_Lumpur</option>
                    <option value="UTC">UTC</option>
                </select>
            </label>
            {Object.values(form.errors).map((error) => (
                <p key={error} role="alert">
                    {error}
                </p>
            ))}
            <button
                className="primary"
                disabled={form.processing || !form.data.name.trim()}
            >
                Save changes
            </button>
            {form.recentlySuccessful && <p aria-live="polite">Brand saved</p>}
        </form>
    )
}

export function Claim({ count, brand }: { count: number; brand: Brand }) {
    const form = useForm({ brand_id: brand.id })
    return (
        <section className="panel list claim">
            <h2>Recover previous drafts</h2>
            <p>
                Import {count} {count === 1 ? 'draft' : 'drafts'} from your
                previous browser session into <strong>{brand.name}</strong>?
                Dismissing this offer leaves the drafts unassigned and removes
                this recovery option.
            </p>
            <div className="row">
                <button
                    className="primary"
                    disabled={form.processing}
                    onClick={() => form.post('/claim')}
                >
                    Import drafts
                </button>
                <button
                    disabled={form.processing}
                    onClick={() => form.delete('/claim')}
                >
                    Dismiss
                </button>
            </div>
        </section>
    )
}
