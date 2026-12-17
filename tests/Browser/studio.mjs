// Run from the project root after npm run build. Use PUPPETEER_MODULE to
// supply an external Puppeteer module and CHROMIUM_PATH for system Chromium.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'

const { default: puppeteer } = await import(
    process.env.PUPPETEER_MODULE || 'puppeteer'
)
assert(!existsSync('public/hot'), 'Stop the Vite dev server first')
assert(existsSync('public/build/manifest.json'), 'Run npm run build')
const tmp = mkdtempSync(resolve('storage/app/private/check-'))
const env = {
    ...process.env,
    APP_ENV: 'testing',
    STUDIO_NODE_BINARY: process.execPath,
    APP_DEBUG: 'false',
    APP_CONFIG_CACHE: tmp + '/config.php',
    APP_KEY: 'base64:' + randomBytes(32).toString('base64'),
    DB_CONNECTION: 'sqlite',
    DB_URL: '',
    DB_DATABASE: tmp + '/test.sqlite',
    SESSION_DRIVER: 'database',
    CACHE_STORE: 'database',
    QUEUE_CONNECTION: 'sync',
    YOUTUBE_DRIVER: 'fake',
    YOUTUBE_API_PUBLISHING: 'true',
    YOUTUBE_PUBLIC_RELEASE: 'false',
    OUTBOUND_PAUSED: 'false',
    BROWSER_PASSWORD: randomBytes(24).toString('hex'),
}
const php = (code) =>
    execFileSync(
        'php',
        [
            '-r',
            String.raw`
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
if (DB::connection()->getDatabaseName() !== getenv('DB_DATABASE') || DB::connection()->getDriverName() !== 'sqlite') exit(2);
` + code,
        ],
        { env },
    )
let browser, server
try {
    writeFileSync(env.DB_DATABASE, '', { mode: 0o600 })
    php(String.raw`
if (Artisan::call('migrate', ['--force'=>true]) !== 0) exit(3);
App\Services\OwnerProvisioner::create('Studio Owner','test@example.test',getenv('BROWSER_PASSWORD'));
$brand=(array) DB::table('brands')->first();
DB::table('brands')->insert([...$brand,'id'=>(string) Illuminate\Support\Str::uuid(),'name'=>'Global']);
`)
    server = spawn('php', ['-S', '127.0.0.1:0', resolve('vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php')], {
        cwd: resolve('public'),
        env,
        stdio: ['ignore', 'ignore', 'pipe'],
    })
    const [start] = await once(server.stderr, 'data')
    const base = String(start).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
    assert(base, String(start))
    browser = await puppeteer.launch({
        executablePath: process.env.CHROMIUM_PATH,
        userDataDir: tmp + '/profile',
        args: process.env.CHROMIUM_NO_SANDBOX === '1' ? ['--no-sandbox'] : [],
    })
    const page = await browser.newPage()
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
        if (r.status() >= 400) console.warn(r.status(), r.url())
    })
    const visible = (sel) => page.waitForSelector(sel, { visible: true })
    const click = async (sel) => {
        await visible(sel)
        await page.click(sel)
    }
    // The New video page has its own test (create.mjs). Older drafts are made through their route.
    const addDraft = (title) =>
        page.evaluate(async (title) => {
            const token = decodeURIComponent(document.cookie.match(/XSRF-TOKEN=([^;]+)/)[1])
            const reply = await fetch('/drafts', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-XSRF-TOKEN': token }, body: JSON.stringify({ title, format: 'AI Pet Comedy', platform: 'YouTube' }) })
            if (!reply.ok) throw Error('Draft not saved: ' + (await reply.text()).slice(0, 300))
        }, title)
    const button = async (name) => {
        const target = await page.waitForFunction(
            (text) =>
                [...document.querySelectorAll('button, nav a')].find(
                    (b) => b.offsetWidth && b.innerText.trim() === text,
                ),
            {},
            name,
        )
        await target.click()
    }
    const heading = (title) =>
        page.waitForFunction(
            (t) => document.querySelector('h1')?.innerText === t,
            {},
            title,
        )
    const fit = async (width) => {
        await page.setViewport({ width, height: 840 })
        await page
            .waitForFunction(
                () => document.documentElement.scrollWidth <= window.innerWidth,
            )
            .catch(async (e) => {
                const wide = await page.evaluate(() =>
                    [...document.querySelectorAll('body *')]
                        .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
                        .slice(-5)
                        .map((el) => el.tagName + '.' + el.className),
                )
                throw new Error(`Overflow at ${width}px: ${wide.join(', ')}`, { cause: e })
            })
    }
    await fit(1280)
    await page.goto(base)
    await visible('[name=email]')
    await page.type('[name=email]', 'test@example.test')
    await page.keyboard.press('Tab')
    await page.keyboard.type(env.BROWSER_PASSWORD)
    await page.keyboard.press('Enter')
    await heading('Overview')
    assert.equal(await page.$('.metrics'), null)
    const figures = await page.$$eval('.figure', (els) =>
        els.map((el) => el.innerText),
    )
    assert.equal(figures.length, 5)
    assert.match(figures[0], /Active drafts\s+0\s+Studio database · refreshed/)
    for (const f of figures.slice(1)) {
        assert.match(f, /Unknown\s+No connected account · never refreshed/)
        assert(!/\b0\b/.test(f))
    }
    console.log('Keyboard login, demo off, figures labelled and unknown')
    const shots = process.env.SCREENSHOT_DIR
    const motion = (value) => page.emulateMediaFeatures([
        { name: 'prefers-reduced-motion', value },
    ])
    const style = (selector, property) =>
        page.$eval(selector, (el, prop) => getComputedStyle(el)[prop], property)
    // PLAN2-01 and PLAN2-02: Clone header button, modal and activity row, with fixture responses for /v1/clone.
    {
        const lime = 'rgb(192, 246, 93)'
        const header = async (width) => {
            await fit(width)
            await visible('header .clone-trigger')
            const box = await page.evaluate(() => {
                const clone = document.querySelector('header .clone-trigger')
                const next = document.querySelector('header .new-video')
                const c = clone.getBoundingClientRect()
                const n = next.getBoundingClientRect()
                const label = clone.querySelector('.clone-label').getBoundingClientRect()
                const actions = [...document.querySelectorAll('header button, header a')].filter((b) => b.offsetWidth)
                return {
                    background: getComputedStyle(clone).backgroundColor,
                    icon: getComputedStyle(clone.querySelector('svg.lucide-copy')).color,
                    next: getComputedStyle(next).backgroundColor,
                    leftOf: c.right <= n.left && n.left - c.right <= 16 && Math.abs(c.top + c.height / 2 - (n.top + n.height / 2)) <= 1,
                    order: actions.indexOf(next) - actions.indexOf(clone),
                    label: label.width > 1,
                    oldShortcut: !!document.querySelector('header .template-shortcut, header a[href="/templates"]'),
                    // Room the header would need for the full label: is collapsing actually necessary?
                    room: document.querySelector('header').clientWidth,
                }
            })
            assert.equal(box.background, 'rgb(18, 20, 17)')
            assert.equal(box.icon, 'rgb(255, 255, 255)')
            assert.equal(box.next, lime)
            assert(box.leftOf, 'Clone sits immediately left of New video at ' + width)
            assert.equal(box.order, 1)
            assert.equal(box.oldShortcut, false)
            const ax = await page.accessibility.snapshot({ root: await page.$('header .clone-trigger') })
            assert.equal(ax.name, 'Clone')
            assert.equal(ax.description, 'Clone a reference video')
            // Keyboard: Clone is the stop immediately before New video.
            await page.focus('header .new-video')
            await page.keyboard.down('Shift')
            await page.keyboard.press('Tab')
            await page.keyboard.up('Shift')
            assert(await page.evaluate(() => document.activeElement.matches('.clone-trigger')), 'Keyboard reaches Clone at ' + width)
            return box
        }
        for (const width of [1440, 820, 390]) {
            const box = await header(width)
            assert.equal(box.label, true, 'Visible Clone label at ' + width)
            await page.hover('header .clone-trigger')
            await page.waitForFunction(() => document.querySelector('#clone-tip').matches(':popover-open'))
            if (shots) await page.screenshot({ path: `${shots}/clone-header-${width}.png`, clip: { x: 0, y: 0, width, height: 140 } })
            await page.mouse.move(1, 400)
            await page.waitForFunction(() => !document.querySelector('#clone-tip').matches(':popover-open'))
            // Sidebar Templates link still works.
            if (width < 1001) await click('.menu')
            await click((width < 1001 ? '.drawer ' : '') + 'nav a[href$="/templates"]')
            await heading('Templates')
            await page.goto(base)
            await heading('Overview')
        }
        // The label collapses only when the header cannot fit it, keeping the name and tooltip.
        const narrow = await header(320)
        assert.equal(narrow.label, false)
        const needed = await page.evaluate(() => {
            const head = document.querySelector('header')
            const probe = document.querySelector('header .clone-trigger').cloneNode(true)
            probe.style.cssText = 'position:absolute;visibility:hidden;width:auto;padding:0 12px'
            probe.querySelector('.clone-label').style.cssText = 'position:static;width:auto;height:auto;clip-path:none'
            head.append(probe)
            const labelled = probe.getBoundingClientRect().width
            probe.remove()
            const widths = ['.row > button', 'h1', '.new-video'].map((s) => head.querySelector(s).scrollWidth)
            const pad = getComputedStyle(head)
            return { labelled, total: widths.reduce((a, b) => a + b, 0) + labelled + 3 * 8, room: head.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight) }
        })
        assert(needed.total > needed.room, `Collapsing at 320 is necessary: ${JSON.stringify(needed)}`)
        // header() left keyboard focus on Clone: the tooltip opens on focus too.
        await page.waitForFunction(() => document.querySelector('#clone-tip').matches(':popover-open'))
        if (shots) await page.screenshot({ path: `${shots}/clone-header-320.png`, clip: { x: 0, y: 0, width: 320, height: 140 } })
        console.log('Clone: black button, white Copy icon, label, tooltip and accessible name left of lime New video at 1440, 820 and 390; collapsed only at 320; sidebar Templates works')

        const clip = tmp + '/clone.mp4'
        execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0x336699:s=48x64:r=10:d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', clip])
        const clipBase64 = (await import('node:fs')).readFileSync(clip).toString('base64')
        const reference = { platform: 'TikTok', kind: 'TikTok', canonical: 'https://tiktok.com/@creator/video/7300000000000000001' }
        const fx = { posts: [], research: [], actions: [], jobs: [] }
        const job = (patch) => ({ id: '61f5ea11-1247-4855-a127-37328bab25b9', status_url: '/v1/clone/61f5ea11-1247-4855-a127-37328bab25b9', title: 'clone', kind: 'Local MP4',
            state: 'queued', stage: 'retrieve', attempt: 1, error_code: null, error: null, notices: [], actions: ['cancel'], result: null, evidence: null, external: true, ...patch })
        const json = (req, status, body) => req.respond({ status, contentType: 'application/json', body: JSON.stringify(body) })
        const intercept = async (req) => {
            const u = new URL(req.url())
            if (!u.pathname.startsWith('/v1/clone') && !(u.pathname === '/v1/research' && req.method() === 'POST')) return req.continue()
            if (u.pathname === '/v1/research') {
                fx.research.push(JSON.parse(req.postData()))
                return json(req, 201, { id: 'b1' })
            }
            if (req.method() === 'GET' && u.pathname === '/v1/clone') return json(req, 200, { jobs: fx.jobs, profiles: [
                { id: '0d9b1a4e-0000-4000-8000-000000000001', platform: 'claude-code', label: 'Claude Code', status: 'Manual JSON import' },
                { id: '0d9b1a4e-0000-4000-8000-000000000002', platform: 'codex', label: 'Codex', status: 'Sign-in required' }] })
            if (req.method() === 'GET') return json(req, 200, fx.jobs[0])
            if (u.pathname === '/v1/clone') {
                // Multipart bodies with a file arrive base64 encoded from fetchPostData.
                const body = req.postData() ?? Buffer.from((await req.fetchPostData()) ?? '', 'base64').toString('latin1')
                fx.posts.push({ body, key: req.headers()['idempotency-key'] })
                await new Promise((r) => setTimeout(r, 400))
                if (body.includes('tiktok.com')) return json(req, 422, { message: 'This TikTok link has no approved export. Upload an authorized MP4 or save an attribution bookmark.', errors: { url: ['This TikTok link has no approved export. Upload an authorized MP4 or save an attribution bookmark.'] }, code: 'unsupported_source', offers: ['upload', 'bookmark'], reference })
                fx.jobs = [job({})]
                return json(req, 202, fx.jobs[0])
            }
            const action = u.pathname.split('/').pop()
            fx.actions.push(action)
            fx.jobs = [job(action === 'retry' ? { attempt: 2, stage: 'extract' } : { state: 'cancelled', actions: [] })]
            return json(req, 200, fx.jobs[0])
        }
        await page.setRequestInterception(true)
        page.on('request', intercept)
        const context = browser.defaultBrowserContext()
        await context.overridePermissions(base, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write'])
        const inside = () => page.evaluate(() => document.querySelector('dialog.clone-dialog')?.contains(document.activeElement))
        const alertText = () => page.$eval('dialog.clone-dialog [role=alert]', (el) => el.innerText)

        for (const width of [1440, 820, 390]) {
            await fit(width)
            await motion('reduce')
            // Keyboard: the trigger opens the labelled modal with the link field focused.
            await page.focus('header .clone-trigger')
            await page.keyboard.press('Enter')
            await visible('dialog.clone-dialog[open]')
            assert.equal(await style('dialog.clone-dialog', 'animationName'), 'none')
            assert.equal(await page.$eval('dialog.clone-dialog', (d) => document.getElementById(d.getAttribute('aria-labelledby')).innerText), 'Clone a video')
            assert(await page.evaluate(() => document.activeElement.name === 'url'))
            if (shots) await page.screenshot({ path: `${shots}/clone-modal-${width}.png` })
            // Focus stays inside the modal while tabbing forwards and backwards.
            for (let i = 0; i < 30; i++) {
                await page.keyboard.press('Tab')
                assert.notEqual(await page.evaluate(() => document.activeElement.closest('.studio, header, nav') ? 'page' : 'ok'), 'page')
            }
            await page.keyboard.down('Shift')
            for (let i = 0; i < 10; i++) await page.keyboard.press('Tab')
            await page.keyboard.up('Shift')
            assert(await inside())
            // Escape closes and returns focus to the trigger.
            await page.keyboard.press('Escape')
            await page.waitForSelector('dialog.clone-dialog', { hidden: true })
            assert(await page.evaluate(() => document.activeElement.matches('.clone-trigger')))
        }
        await motion('no-preference')
        await fit(1440)
        await click('header .clone-trigger')
        await visible('dialog.clone-dialog[open]')

        // Paste a link: platform detection is immediate.
        await page.evaluate(() => navigator.clipboard.writeText('https://youtube.com/shorts/abcdefghijk'))
        await page.focus('dialog [name=url]')
        await page.keyboard.down('Control')
        await page.keyboard.press('KeyV', { commands: ['Paste'] })
        await page.keyboard.up('Control')
        await page.waitForFunction(() => document.querySelector('#clone-detected').innerText === 'Detected: YouTube Shorts')
        assert.equal(await page.$eval('dialog [name=url]', (el) => el.value), 'https://youtube.com/shorts/abcdefghijk')

        // Native validation blocks a submission without expiry or consent; nothing is sent.
        await button('Analyze video')
        assert.equal(fx.posts.length, 0)
        assert(await page.$eval('dialog [name="permission[expires_on]"]', (el) => el.matches(':invalid')))
        const tomorrow = await page.$eval('dialog [name="permission[expires_on]"]', (el) => el.min)
        await page.$eval('dialog [name="permission[expires_on]"]', (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })) }, tomorrow)
        await page.click('dialog [name=authorized]')
        // Invalid link.
        await page.click('dialog [name=url]', { clickCount: 3 })
        await page.keyboard.type('http://media.example.invalid/a.mp4')
        assert.equal(await page.$eval('#clone-detected', (el) => el.innerText), 'Detected: HTTPS required')
        await button('Analyze video')
        assert.equal(await alertText(), 'Use a valid HTTPS link.')
        assert.equal(await page.$eval('dialog [name=url]', (el) => el.getAttribute('aria-invalid')), 'true')
        // Reconstruction needs documented rights and each allowed use.
        await page.click('dialog [name=url]', { clickCount: 3 })
        await page.keyboard.type('https://www.tiktok.com/@creator/video/7300000000000000001')
        assert.equal(await page.$eval('#clone-detected', (el) => el.innerText), 'Detected: TikTok')
        await page.select('dialog [name=mode]', 'reconstruction')
        await visible('dialog [name="permission[evidence]"]')
        await button('Analyze video')
        assert(await page.$eval('dialog [name="permission[evidence]"]', (el) => el.matches(':invalid')))
        await page.type('dialog [name="permission[evidence]"]', 'Licence 2026-44 on file')
        await button('Analyze video')
        assert.match(await alertText(), /Select each use/)
        assert.equal(fx.posts.length, 0)
        await page.select('dialog [name=mode]', 'formula')
        await page.select('dialog [name=style]', 'generative')
        // A rejected social link offers upload or an attribution-only bookmark and keeps safe choices.
        await button('Analyze video')
        await page.waitForFunction(() => document.querySelector('dialog .clone-error')?.dataset.code === 'unsupported_source')
        assert.match(await alertText(), /no approved export/)
        assert.equal(fx.posts.length, 1)
        assert.equal(await page.$eval('dialog [name=style]', (el) => el.value), 'generative')
        assert.equal(await page.$eval('dialog [name="permission[expires_on]"]', (el) => el.value), tomorrow)
        assert(await page.$eval('dialog [name=authorized]', (el) => el.checked))
        if (shots) {
            await fit(390)
            await page.$eval('dialog .clone-error', (el) => el.scrollIntoView({ block: 'nearest' }))
            await page.screenshot({ path: `${shots}/clone-rejected-390.png` })
            await fit(1440)
        }
        await button('Save attribution bookmark')
        await page.waitForFunction(() => /cannot be analyzed/.test(document.querySelector('.clone-saved').innerText))
        assert.deepEqual([fx.research[0].method, fx.research[0].purpose, fx.research[0].url, fx.research[0].platform], ['bookmark', 'attribution', reference.canonical, 'TikTok'])

        // Upload by keyboard: switching source focuses the file input; Space opens the chooser.
        await button('Upload')
        assert(await page.evaluate(() => document.activeElement.type === 'file'))
        assert.equal(await page.$('dialog [name=url]'), null, 'One active source at a time')
        // Headless Chromium occasionally drops the first activation while focus settles; retry once.
        const choose = () => Promise.all([page.waitForFileChooser({ timeout: 5000 }), page.keyboard.press('Space')])
        const [chooser] = await choose().catch(async () => {
            await page.focus('dialog input[type=file]')
            return choose()
        })
        await chooser.accept([clip])
        await page.waitForFunction(() => /^clone\.mp4 · 0\.0 MiB · 2\.0 s · 48 × 64$/.test(document.querySelector('.clone-file')?.innerText))
        // Drop: an oversized file and a non-MP4 are refused before upload.
        const drop = (name, size, type) => page.evaluate((name, size, type, b64) => {
            const bytes = size ? new Uint8Array(size) : Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
            const data = new DataTransfer()
            data.items.add(new File([bytes], name, { type }))
            const zone = document.querySelector('.clone-drop')
            for (const kind of ['dragenter', 'dragover', 'drop']) zone.dispatchEvent(new DragEvent(kind, { dataTransfer: data, bubbles: true, cancelable: true }))
        }, name, size, type, clipBase64)
        await drop('huge.mp4', 21 * 1024 * 1024, 'video/mp4')
        assert.equal(await alertText(), 'Maximum file size is 20 MiB.')
        await drop('notes.txt', 10, 'text/plain')
        assert.equal(await alertText(), 'Choose an MP4 file.')
        await drop('dropped.mp4', 0, 'video/mp4')
        await page.waitForFunction(() => document.querySelector('.clone-file')?.innerText.startsWith('dropped.mp4'))
        assert.equal(await page.$('dialog [role=alert]'), null)
        // Paste a file while the link source is active: the modal switches to Upload.
        await button('URL')
        await page.evaluate((b64) => {
            const data = new DataTransfer()
            data.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'pasted.mp4', { type: 'video/mp4' }))
            document.querySelector('dialog [name=url]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
        }, clipBase64)
        await page.waitForFunction(() => document.querySelector('.clone-file')?.innerText.startsWith('pasted.mp4'))
        assert.equal(await page.$eval('dialog [aria-pressed=true]', (el) => el.innerText), 'Upload')
        if (shots) {
            await fit(390)
            await page.waitForFunction(() => document.querySelector('.clone-file')?.innerText.includes('48 × 64'))
            await page.screenshot({ path: `${shots}/clone-upload-390.png` })
            await fit(1440)
        }

        // Planner account: status, data transfer and quote are shown before submission. Codex cannot be chosen.
        assert(await page.$eval('dialog [name=planner_choice] option:nth-child(3)', (el) => el.disabled))
        await page.select('dialog [name=planner_choice]', '0d9b1a4e-0000-4000-8000-000000000001')
        const summary = await page.$eval('dialog .clone-summary', (el) => el.innerText)
        assert.match(summary, /Manual JSON import/)
        assert.match(summary, /Claude Code/)
        assert.match(summary, /RM 0\.00/)
        assert.match(await page.$eval('dialog .clone-consent', (el) => el.innerText), /share its evidence with this planner/)

        // Double activation sends one request with one Idempotency-Key.
        await page.$eval('dialog button.primary', (b) => { b.click(); b.click() })
        assert(await page.$eval('dialog button.primary', (b) => b.disabled))
        await page.waitForFunction(() => document.getElementById('clone-heading')?.innerText === 'Clone activity')
        assert.equal(fx.posts.length, 2)
        const sent = fx.posts[1].body
        for (const part of ['name="clip"; filename="pasted.mp4"', 'name="planner[kind]"\r\n\r\nclaude-code', 'name="permission[allow_external_analysis]"\r\n\r\n1', 'name="style"\r\n\r\ngenerative'])
            assert(sent.includes(part), part)
        assert(!sent.includes('name="url"'), 'Upload excludes the link source')
        // Stages without fabricated percentages; a persistent, polite activity row.
        const stagesText = await page.$$eval('.clone-stages li', (li) => li.map((l) => l.firstChild.textContent))
        assert.deepEqual(stagesText, ['Retrieve', 'Extract frames and audio', 'Transcribe', 'Analyze', 'Identify patterns', 'Build template', 'Ready for refinement'])
        assert.equal(await page.$$eval('.clone-stages [aria-current=step]', (li) => li.length), 1)
        assert.equal(await page.$('dialog.clone-dialog progress, dialog.clone-dialog [role=progressbar]'), null)
        assert(!/\d\s*%/.test(await page.$eval('dialog.clone-dialog', (d) => d.innerText)))
        assert.equal(await page.$eval('.context .clone-activity-text', (el) => el.getAttribute('aria-live')), 'polite')
        if (shots) await page.screenshot({ path: shots + '/clone-activity-1440.png' })
        await button('Close · work continues')
        await page.waitForSelector('dialog.clone-dialog', { hidden: true })
        assert(await page.evaluate(() => document.activeElement.matches('.clone-trigger')))
        // Work continues: the row follows server state through polling.
        fx.jobs = [job({ state: 'running', stage: 'extract' })]
        await page.waitForFunction(() => /Extract frames and audio/.test(document.querySelector('.clone-activity-text').innerText), { timeout: 8000 })
        fx.jobs = [job({ state: 'failed', stage: 'retrieve', error_code: 'source_unavailable', error: 'The approved host did not return media. Retry later or upload a copy.', actions: ['retry', 'cancel'] })]
        await page.waitForFunction(() => /Stopped at Retrieve/.test(document.querySelector('.clone-activity-text').innerText), { timeout: 10000 })
        await click('.clone-activity button:nth-child(2)')
        await page.waitForFunction(() => /Extract frames and audio/.test(document.querySelector('.clone-activity-text').innerText))
        assert.deepEqual(fx.actions, ['retry'])
        // Reopen from the row: the modal shows the job and returns focus to the row's button.
        await page.click('.clone-activity button')
        await visible('dialog.clone-dialog[open]')
        assert.match(await page.$eval('dialog .clone-job-title', (el) => el.innerText), /attempt 2/)
        await button('Cancel job')
        await page.waitForFunction(() => document.querySelector('dialog .clone-state').innerText === 'Cancelled')
        assert.deepEqual(fx.actions, ['retry', 'cancel'])
        await page.keyboard.press('Escape')
        await page.waitForSelector('dialog.clone-dialog', { hidden: true })
        assert(await page.evaluate(() => document.activeElement.matches('.clone-activity button')))
        // After a reload, the row resumes from the server with the result link.
        fx.jobs = [job({ state: 'succeeded', stage: 'ready', actions: [], result: '/templates/0d9b1a4e-0000-4000-8000-000000000009/refine' })]
        await page.reload()
        await page.waitForFunction(() => document.querySelector('.clone-activity a')?.getAttribute('href') === '/templates/0d9b1a4e-0000-4000-8000-000000000009/refine')
        assert.match(await page.$eval('.clone-activity-text', (el) => el.innerText), /Ready for refinement/)
        await fit(390)
        if (shots) await page.screenshot({ path: shots + '/clone-row-390.png' })
        await fit(1440)
        page.off('request', intercept)
        await page.setRequestInterception(false)
        await page.reload()
        await heading('Overview')
        assert.equal(await page.$('.clone-activity'), null)
        await fit(1280)
        console.log('Clone modal: keyboard open, focus kept inside, Escape and focus return, paste, drag, keyboard file choice, permission and input validation, bookmark offer, account choice, one request per double submit, stages without percentages, polite persistent row with retry, cancel, reopen and result')
    }
    // PLAN2-07: real upload, real ExtractScenes run on the analysis queue, evidence viewer seeks the private player.
    {
        const fixture = String(php(String.raw`echo Tests\Feature\MediaFixtures::english()['path'];`))
        const clip = readFileSync(fixture).toString('base64')
        const brandId = await page.evaluate(() => {
            const el = document.querySelector('#app[data-page]')
            return JSON.parse(el ? el.dataset.page : document.querySelector('script[data-page]').textContent).props.brand.id
        })
        assert.match(brandId, /^[0-9a-f-]{36}$/)
        const accepted = await page.evaluate(async (data, brand) => {
            const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
            const form = new FormData()
            const fields = { brand_id: brand, authorized: '1', mode: 'formula', style: 'auto', language: 'auto', 'permission[basis]': 'owner',
                'permission[expires_on]': new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10), 'permission[allow_external_analysis]': '0', 'planner[kind]': 'manual' }
            Object.entries(fields).forEach(([k, v]) => form.set(k, v))
            form.set('clip', new File([bytes], 'ice.mp4', { type: 'video/mp4' }))
            const xsrf = decodeURIComponent(document.cookie.split('; ').find((c) => c.startsWith('XSRF-TOKEN=')).slice(11))
            const r = await fetch('/v1/clone', { method: 'POST', body: form, headers: { Accept: 'application/json', 'X-XSRF-TOKEN': xsrf, 'Idempotency-Key': crypto.randomUUID() } })
            return [r.status, await r.json()]
        }, clip, brandId)
        assert.equal(accepted[0], 202, JSON.stringify(accepted[1]))
        execFileSync('php', ['artisan', 'queue:work', 'database', '--queue=analysis', '--once', '--stop-when-empty'], { env })
        await page.reload()
        await page.waitForFunction(() => /Analysis input needed/.test(document.querySelector('.clone-activity-text')?.innerText ?? ''), { timeout: 8000 })
        await click('.clone-activity button')
        await visible('dialog.clone-dialog[open] .evidence-viewer')
        const scenes = await page.$$eval('.evidence-scenes button', (b) => b.map((x) => [Number(x.dataset.start), x.innerText]))
        assert.equal(scenes.length, 3)
        assert(Math.abs(scenes[1][0] - 2000) <= 34 && Math.abs(scenes[2][0] - 4500) <= 34, JSON.stringify(scenes))
        assert.match(scenes[2][1], /0:04\.5–0:06\.0/)
        assert.match(await page.$eval('.evidence-facts', (el) => el.innerText), /Unavailable · no permitted local engine/)
        assert.match(await page.$eval('.evidence-gaps', (el) => el.innerText), /Import timestamped text/)
        // Mixed or uncertain speech: an explicit output-language choice is offered.
        await visible('.clone-language')
        // Import a WebVTT transcript through the viewer; its lines appear with timestamps.
        await page.$eval('.clone-evidence details summary', (s) => s.click())
        await page.type('.clone-evidence details textarea', 'WEBVTT\n\n00:00:00.500 --> 00:00:02.200\nWhy does ice float on water\n\n00:00:03.000 --> 00:00:04.400\nBecause it is less dense\n')
        await button('Save transcript')
        await page.waitForSelector('.evidence-lines button')
        assert.equal(await page.$('.clone-language'), null, 'English transcript settles the language')
        // The private player loads; selecting a scene seeks to its start.
        await page.waitForFunction(() => document.querySelector('.evidence-player video').readyState >= 1, { timeout: 8000 })
        const seek = async (selector) => {
            const target = await page.$(selector)
            await target.focus()
            const seeked = page.evaluate(() => new Promise((r) => document.querySelector('.evidence-player video').addEventListener('seeked', r, { once: true })))
            await page.keyboard.press('Enter')
            await seeked
            return page.$eval('.evidence-player video', (v) => v.currentTime)
        }
        const third = await seek('.evidence-scenes li:nth-child(3) button')
        assert(Math.abs(third - scenes[2][0] / 1000) < 0.05, 'Scene 3 seek ' + third)
        assert.equal(await page.$eval('.evidence-scenes li:nth-child(3) button', (b) => b.getAttribute('aria-current')), 'true')
        await page.waitForFunction(() => /Scene 3 of 3 · 0:04\.5/.test(document.querySelector('.evidence-now').innerText))
        const second = await seek('.evidence-scenes li:nth-child(2) button')
        assert(Math.abs(second - scenes[1][0] / 1000) < 0.05, 'Scene 2 seek ' + second)
        const line = await seek('.evidence-lines li:nth-child(2) button')
        assert(Math.abs(line - 3) < 0.05, 'Transcript seek ' + line)
        assert.equal(await page.$eval('.evidence-player track', (t) => t.kind), 'captions')
        for (const width of [1440, 390]) {
            await fit(width)
            await page.$eval('.evidence-scenes', (el) => el.scrollIntoView({ block: 'center' }))
            if (shots) await page.screenshot({ path: `${shots}/evidence-viewer-${width}.png` })
        }
        await fit(1440)
        await page.$eval('.evidence-player', (el) => el.scrollIntoView({ block: 'start' }))
        if (shots) await page.screenshot({ path: `${shots}/evidence-player-1440.png` })
        await page.keyboard.press('Escape')
        await page.waitForSelector('dialog.clone-dialog', { hidden: true })
        // Leave later sections an empty research library: revoke the reference and drop the test request.
        php(String.raw`
$sources = DB::table('clone_requests')->whereNotNull('source_id')->pluck('source_id');
DB::table('clone_attempts')->delete();
DB::table('clone_requests')->delete();
foreach (DB::table('research_sources')->whereIn('id', $sources)->get() as $source) App\Services\Research::remove($source);
DB::table('source_permissions')->delete();`)
        await page.reload()
        await heading('Overview')
        assert.equal(await page.$('.clone-activity'), null)
        await fit(1280)
        console.log('Evidence viewer: real upload and scene extraction, three measured scenes, unavailable transcript marked, WebVTT import, scene and transcript selection seek the private player, captions track')
    }
    // PLAN2-08: AI provider page shows per-profile clone analysis readiness.
    {
        const brandId = await page.evaluate(() => {
            const el = document.querySelector('#app[data-page]')
            return JSON.parse(el ? el.dataset.page : document.querySelector('script[data-page]').textContent).props.brand.id
        })
        assert.match(brandId, /^[0-9a-f-]{36}$/)
        php(String.raw`
$brand = DB::table('brands')->find('${brandId}');
foreach ([['codex', 'Studio Codex'], ['claude-code', 'Owner Claude']] as [$platform, $label]) {
    DB::table('studio_connections')->insert(['id' => (string) Illuminate\Support\Str::uuid(), 'brand_id' => $brand->id, 'platform' => $platform, 'label' => $label, 'created_at' => now(), 'updated_at' => now()]);
}`)
        await page.goto(base + '/ai-provider')
        await visible('.planner-readiness')
        assert.match(await page.$eval('.planner-readiness', (el) => el.innerText), /Clone analysis · AI analysis is switched off[\s\S]*Not sent · no visual claims accepted/)
        assert.equal(await page.$('.planner-readiness dt:nth-of-type(3)'), null)
        for (const width of [1440, 390]) {
            await fit(width)
            await page.$eval('.planner-readiness', (el) => el.scrollIntoView({ block: 'center' }))
            if (shots) await page.screenshot({ path: `${shots}/planner-status-${width}.png` })
        }
        await fit(1280)
        await page.goto(base)
        await heading('Overview')
        console.log('AI provider: per-profile clone analysis readiness without a fabricated reset time')
    }
    // PLAN2-09, 10 and 12: template library views, filters, empty states, cards, detail, restore, conflict, duplicate and archive.
    {
        const brandId = await page.evaluate(() => {
            const el = document.querySelector('#app[data-page]')
            return JSON.parse(el ? el.dataset.page : document.querySelector('script[data-page]').textContent).props.brand.id
        })
        const inner = (sel) => page.$eval(sel, (el) => el.innerText)
        const cards = () => page.$$eval('.template-card', (els) => els.map((el) => el.querySelector('h3').innerText))
        const current = () => page.$eval('.template-views a[aria-current="page"]', (a) => a.innerText.replace(/\s+/g, ' ').trim())
        const view = async (label) => {
            // The view links can be re-rendered between lookup and key press (Inertia swap or resize),
            // so look the link up again and retry; navigation is always by keyboard.
            for (let attempt = 1; ; attempt++) {
                const link = await page.waitForFunction((t) => [...document.querySelectorAll('.template-views a')].find((a) => a.firstChild.textContent.trim() === t), {}, label)
                await link.focus()
                await page.keyboard.press('Enter')
                try {
                    await page.waitForFunction((t) => document.querySelector('.template-views a[aria-current="page"]')?.firstChild.textContent.trim() === t, { timeout: 5000 }, label)
                    return
                } catch (error) {
                    if (attempt >= 3) throw error
                }
            }
        }
        // Sidebar access at every width, empty states in all six views with a working Clone shortcut.
        for (const width of [1440, 820, 390]) {
            await fit(width)
            await page.goto(base)
            await heading('Overview')
            if (width < 1001) await click('.menu')
            await click((width < 1001 ? '.drawer ' : 'aside ') + 'nav a[href$="/templates"]')
            await heading('Templates')
            await visible('.template-empty')
        }
        await fit(1440)
        for (const label of ['All templates', 'Not refined', 'Refining', 'Ready', 'Scheduled', 'Archived']) {
            await view(label)
            await visible('.template-empty')
            assert.equal((await cards()).length, 0)
            assert.match(await inner('.template-empty'), label === 'All templates' ? /No templates yet/ : /\./)
        }
        await fit(390)
        await view('All templates')
        if (shots) await page.screenshot({ path: `${shots}/templates-empty-390.png` })
        await click('.template-empty button.primary')
        await visible('dialog.clone-dialog[open]')
        await page.keyboard.press('Escape')
        await page.waitForSelector('dialog.clone-dialog', { hidden: true })
        await fit(1440)

        const seeded = JSON.parse(String(php(String.raw`
$brand = DB::table('brands')->find('${brandId}');
$user = (int) DB::table('users')->value('id');
$make = function (string $title, array $spec = []) use ($brand, $user) {
    $source = App\Services\Research::record($brand, $user, ['title' => 'Reference clip '.substr(md5($title), 0, 6), 'platform' => 'YouTube', 'purpose' => 'analysis', 'method' => 'notes', 'notes' => 'Owner notes', 'provenance' => 'Owner', 'observed_on' => today()->toDateString(), 'expires_on' => today()->addMonth()->toDateString()]);
    $analysis = App\Services\ReferenceAnalysis::analyze($brand, $user, $source, ['narrative' => ['premise' => 'A teacher explains density', 'character' => 'teacher', 'action' => 'drops ice into a jar', 'location' => 'kitchen', 'payoff' => 'the ice floats']]);
    $t = App\Services\ReferenceTemplates::create($brand, $user, $analysis, ['hook' => 'Open on '.$title, 'audience' => 'Curious adults', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube', 'beats' => ['Question', 'Demonstrate', 'Answer'], 'parameters' => ['duration_ms' => [30000, 45000], 'shots' => [3, 6], 'hook_ms' => [200, 1600]]]);
    App\Services\PlanTemplates::register($brand, $t['id'], ['name' => $title, ...$spec]);
    return ['revision' => $t['id'], 'family' => $t['family_id'], 'source' => $source, 'analysis' => $analysis];
};
$approve = function (string $revision) {
    DB::table('reference_templates')->where('id', $revision)->update(['status' => 'approved']);
    DB::table('template_families')->where('working_id', $revision)->update(['approved_id' => $revision, 'stage' => 'ready']);
};
$long = $make('Mengapakah ais terapung di permukaan air walaupun ia pepejal: penjelasan saintifik ringkas untuk pelajar sekolah rendah', ['language' => 'ms', 'style' => 'flat_cartoon']);
$expired = $make('Glacier ice cores');
DB::table('research_sources')->where('id', $expired['source'])->update(['expires_on' => today()->toDateString()]);
$refining = $make('Why bridges hum');
$v2 = App\Services\ReferenceTemplates::create($brand, $user, $refining['analysis'], ['family_id' => $refining['family'], 'hook' => 'Open on a humming cable close-up', 'audience' => 'Curious teenagers', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube', 'beats' => ['Close-up', 'Question', 'Experiment', 'Answer'], 'parameters' => ['duration_ms' => [30000, 60000], 'shots' => [4, 8], 'hook_ms' => [200, 1200]]]);
App\Services\PlanTemplates::register($brand, $v2['id'], ['name' => 'Why bridges hum']);
$ready = $make('Paper boats sinking', ['style' => 'generative']);
$approve($ready['revision']);
$png = tempnam(sys_get_temp_dir(), 'cover');
$image = imagecreatetruecolor(540, 960);
imagefill($image, 0, 0, imagecolorallocate($image, 52, 92, 140));
imagefilledellipse($image, 270, 480, 320, 320, imagecolorallocate($image, 249, 244, 223));
imagepng($image, $png);
$cover = App\Services\PlanAssets::store($brand, $ready['revision'], $png);
unlink($png);
DB::table('template_families')->where('id', $ready['family'])->update(['cover_id' => $cover]);
$scheduled = $make('Kite physics today');
$approve($scheduled['revision']);
$profile = (string) Illuminate\Support\Str::uuid();
DB::table('studio_connections')->insert(['id' => $profile, 'brand_id' => $brand->id, 'platform' => 'tiktok', 'label' => 'TikTok MY', 'created_at' => now(), 'updated_at' => now()]);
$schedule = (string) Illuminate\Support\Str::uuid();
DB::table('template_schedules')->insert(['id' => $schedule, 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'revision_id' => $scheduled['revision'], 'user_id' => $user, 'name' => 'Weekday', 'timezone' => 'Asia/Kuala_Lumpur', 'generate_at' => '06:00', 'publish_slots' => '["12:00"]', 'weekdays' => '[1,2,3,4,5]', 'daily_count' => 1, 'topic_policy' => '{}', 'mode' => 'review', 'state' => 'active', 'created_at' => now(), 'updated_at' => now()]);
DB::table('schedule_targets')->insert(['id' => (string) Illuminate\Support\Str::uuid(), 'schedule_id' => $schedule, 'profile_id' => $profile, 'platform' => 'tiktok', 'created_at' => now(), 'updated_at' => now()]);
DB::table('schedule_occurrences')->insert(['id' => (string) Illuminate\Support\Str::uuid(), 'workspace_id' => $brand->workspace_id, 'brand_id' => $brand->id, 'schedule_id' => $schedule, 'slot' => 0, 'local_date' => today()->addDay()->toDateString(), 'due_at' => now()->addDay(), 'publish_at' => now()->addDay()->addHours(6), 'snapshot' => '{}', 'state' => 'pending', 'created_at' => now(), 'updated_at' => now()]);
$archived = $make('Old lighthouse lamps');
DB::table('template_families')->where('id', $archived['family'])->update(['archived_at' => now(), 'stage' => 'archived']);
$revoked = $make('Volcano glass shards');
App\Services\Research::remove(DB::table('research_sources')->find($revoked['source']));
echo json_encode(compact('long', 'expired', 'refining', 'ready', 'scheduled', 'archived', 'revoked') + ['v2' => $v2['id']]);`)))
        await page.goto(base + '/templates')
        await heading('Templates')
        await page.waitForFunction(() => document.querySelectorAll('.template-card').length === 7)
        assert.equal(await current(), 'All templates 7')
        const counts = await page.$$eval('.template-views a', (as) => as.map((a) => a.innerText.replace(/\s+/g, ' ').trim()))
        assert.deepEqual(counts, ['All templates 7', 'Not refined 2', 'Refining 1', 'Ready 2', 'Scheduled 1', 'Archived 1'])
        for (const [label, expected] of [['Not refined', ['Glacier ice cores', 'Mengapakah']], ['Refining', ['Why bridges hum']], ['Ready', ['Kite physics today', 'Paper boats sinking']], ['Scheduled', ['Kite physics today']], ['Archived', ['Old lighthouse lamps']]]) {
            await view(label)
            const names = (await cards()).sort()
            assert.equal(names.length, expected.length, label + ': ' + names)
            expected.forEach((name, i) => assert(names[i].startsWith(name), label + ': ' + names))
        }
        // The view lives in the query string; reload keeps it.
        assert.match(page.url(), /\/templates\?view=archived$/)
        await page.reload()
        assert.equal(await current(), 'Archived 1')
        await view('All templates')

        // Cards: portrait placeholders before approval, a private cover once approved, long Malay titles wrap inside the card, missing metrics, eligibility and revoked sources.
        const card = (name) => page.evaluateHandle((n) => [...document.querySelectorAll('.template-card')].find((c) => c.querySelector('h3').innerText.startsWith(n)), name)
        const facts = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.template-card')].map((c) => {
            const media = c.querySelector(':scope > img, :scope > .template-poster').getBoundingClientRect()
            const title = c.querySelector('h3')
            return [title.innerText, {
                poster: c.querySelector(':scope > .template-poster')?.dataset.style ?? null,
                cover: c.querySelector(':scope > img')?.getAttribute('src') ?? null,
                portrait: media.height > media.width,
                fits: title.scrollWidth <= title.clientWidth + 1 && c.scrollWidth <= c.clientWidth + 1,
                buttons: [...c.querySelectorAll('footer :is(a, button)')].map((b) => b.innerText.trim() + (b.disabled ? ' (disabled)' : '')),
                text: c.innerText,
            }]
        })))
        const fact = (prefix) => Object.entries(facts).find(([name]) => name.startsWith(prefix))[1]
        for (const f of Object.values(facts)) assert(f.portrait && f.fits, JSON.stringify(f))
        assert.equal(fact('Mengapakah a').poster, 'flat_cartoon')
        assert.match(fact('Mengapakah a').text, /Bahasa Melayu[\s\S]*30–45 s[\s\S]*Not scheduled[\s\S]*Not measured/)
        assert.deepEqual(fact('Mengapakah a').buttons, ['Inspect and refine', 'Duplicate', 'Archive'])
        assert.match(fact('Paper boats s').cover, /^\/v1\/plan-assets\/[0-9a-f-]{36}$/)
        await page.$eval(`.template-card img[src="${fact('Paper boats s').cover}"]`, (img) => img.scrollIntoView({ block: 'center' }))
        await page.waitForFunction((src) => document.querySelector(`.template-card img[src="${src}"]`).naturalWidth === 540, { timeout: 8000 }, fact('Paper boats s').cover)
        assert.deepEqual(fact('Paper boats s').buttons, ['Generate', 'Schedule', 'Duplicate', 'Archive'])
        assert.match(fact('Kite physics').text, /Destinations\s+1[\s\S]*Next run\s+(?!Not scheduled)\S/)
        assert.deepEqual(fact('Kite physics').buttons, ['Generate', 'Manage schedule', 'Duplicate', 'Archive'])
        assert.deepEqual(fact('Glacier ice c').buttons, ['Inspect and refine (disabled)', 'Duplicate (disabled)', 'Archive'])
        assert.match(fact('Glacier ice c').text, /Rights expired[\s\S]*Source permission expired/)
        assert.equal(fact('Volcano glass').poster, 'revoked')
        assert.deepEqual(fact('Volcano glass').buttons, [])
        assert.match(fact('Volcano glass').text, /Source permission ended[\s\S]*kept for audit/)
        assert.deepEqual(fact('Old lighthouse').buttons, ['Restore'])
        const disabledReason = await page.evaluate((el) => {
            const b = el.querySelector('footer button:disabled')
            return document.getElementById(b.getAttribute('aria-describedby')).innerText
        }, await card('Glacier ice cores'))
        assert.match(disabledReason, /Renew it in Research/)

        // Filters: search, style and language update the query string; clear returns all.
        await page.type('.template-search input', 'sungai')
        await page.waitForFunction(() => location.search.includes('q=sungai'))
        await page.waitForFunction(() => document.querySelectorAll('.template-card').length === 0)
        await visible('.template-empty a')
        assert.match(await inner('.template-empty'), /No templates match these filters/)
        await page.click('.template-search input', { clickCount: 3 })
        await page.keyboard.type('ais terapung')
        await page.keyboard.press('Enter')
        await page.waitForFunction(() => document.querySelectorAll('.template-card').length === 1 && new URLSearchParams(location.search).get('q') === 'ais terapung')
        await page.select('.template-filters select[name=language]', 'ms')
        await page.waitForFunction(() => location.search.includes('language=ms') && document.querySelectorAll('.template-card').length === 1)
        await page.select('.template-filters select[name=style]', 'generative')
        await page.waitForFunction(() => location.search.includes('style=generative') && document.querySelectorAll('.template-card').length === 0)
        await click('.template-empty a')
        await page.waitForFunction(() => location.search === '' && document.querySelectorAll('.template-card').length === 7)
        assert.equal(await page.$eval('.template-search input', (i) => i.value), '')
        await page.select('.template-filters select[name=style]', 'generative')
        await page.waitForFunction(() => document.querySelectorAll('.template-card').length === 1)
        await view('Ready')
        assert.match(page.url(), /view=ready/)
        assert.match(page.url(), /style=generative/)
        assert.deepEqual(await cards(), ['Paper boats sinking'])
        await page.goto(base + '/templates')
        await page.waitForFunction(() => document.querySelectorAll('.template-card').length === 7)

        for (const width of [1440, 820, 390]) {
            await fit(width)
            if (shots) await page.screenshot({ path: `${shots}/templates-library-${width}.png`, fullPage: width !== 1440 })
        }
        if (shots) {
            await fit(390)
            await page.$eval('.template-card[data-state="revoked"]', (el) => el.scrollIntoView({ block: 'center' }))
            await page.screenshot({ path: `${shots}/templates-revoked-390.png` })
        }
        await fit(1440)

        // Keyboard: the card title link opens the family; history, comparison and restore append a version.
        const link = await page.evaluateHandle(() => [...document.querySelectorAll('.template-card a.card-link')].find((a) => a.innerText === 'Why bridges hum'))
        await link.focus()
        assert.equal(await page.evaluate(() => !!document.querySelector('.template-card:has(a.card-link:focus-visible)')), true)
        await page.keyboard.press('Enter')
        await page.waitForFunction((id) => location.pathname === '/templates/' + id, {}, seeded.v2)
        await visible('.template-detail')
        assert.deepEqual(await page.$$eval('.template-history li b', (b) => b.map((x) => x.innerText)), ['v2', 'v1'])
        assert.match(await inner('.template-diff'), /Changes from v1 to v2[\s\S]*hook[\s\S]*Open on Why bridges hum[\s\S]*Open on a humming cable close-up/)
        for (const width of [1440, 390]) {
            await fit(width)
            await page.$eval('.template-detail', (el) => el.scrollIntoView({ block: 'start' }))
            if (shots) await page.screenshot({ path: `${shots}/template-detail-${width}.png` })
        }
        await fit(1440)
        await page.focus('.template-history li:nth-child(2) button')
        await page.keyboard.press('Enter')
        await page.waitForFunction(() => /^\/templates\/[0-9a-f-]{36}$/.test(location.pathname) && document.querySelectorAll('.template-history li').length === 3)
        assert.deepEqual(await page.$$eval('.template-history li b', (b) => b.map((x) => x.innerText)), ['v3', 'v2', 'v1'])
        assert.match(await inner('.template-history li:first-child'), /Restored v1[\s\S]*Working/)
        assert.match(await inner('.template-diff'), /No differences|Changes from v2 to v3/)
        // A second tab restored meanwhile: this page's base is stale, so the next restore returns one conflict with a comparison link.
        const working = page.url().split('/templates/')[1]
        php(String.raw`App\Services\Templates\Families::restore(DB::table('brands')->find('${brandId}'), (int) DB::table('users')->value('id'), '${seeded.v2}', '${working}', 'other-tab');`)
        const versions = Number(php(String.raw`echo DB::table('reference_templates')->where('family_id', '${seeded.refining.family}')->count();`))
        assert.equal(versions, 4)
        await page.focus('.template-history li:nth-child(3) button')
        await page.keyboard.press('Enter')
        await visible('.template-problem[role=alert] a')
        assert.match(await inner('.template-problem'), /changed since you opened it/)
        assert.equal(Number(php(String.raw`echo DB::table('reference_templates')->where('family_id', '${seeded.refining.family}')->count();`)), 4)
        if (shots) await page.screenshot({ path: `${shots}/template-conflict-1440.png` })
        await click('.template-problem a')
        await page.waitForFunction(() => document.querySelectorAll('.template-history li').length === 4 && location.search.startsWith('?compare='))

        // Duplicate and archive from the library cards.
        await page.goto(base + '/templates?view=not_refined')
        await page.waitForFunction(() => document.querySelectorAll('.template-card').length === 2)
        const duplicate = await page.evaluateHandle((el) => [...el.querySelectorAll('footer button')].find((b) => b.innerText.trim() === 'Duplicate'), await card('Mengapakah'))
        await duplicate.click()
        await page.waitForFunction(() => document.querySelectorAll('.template-card').length === 3)
        assert((await cards()).some((n) => n.startsWith('Copy of Mengapakah')))
        const archive = await page.evaluateHandle((el) => [...el.querySelectorAll('footer button')].find((b) => b.innerText.trim() === 'Archive'), await card('Copy of Mengapakah'))
        await archive.click()
        await page.waitForFunction(() => document.querySelectorAll('.template-card').length === 2)
        await page.waitForFunction(() => /Archived 2/.test([...document.querySelectorAll('.template-views a')].map((a) => a.innerText.replace(/\s+/g, ' ')).join('|')))
        await view('Archived')
        const restore = await page.evaluateHandle((el) => el.querySelector('footer button'), await card('Copy of Mengapakah'))
        await restore.click()
        await page.waitForFunction(() => document.querySelectorAll('.template-card').length === 1)
        await view('Refining')
        assert((await cards()).some((n) => n.startsWith('Copy of Mengapakah')))

        // Reduced motion: no card transition.
        await motion('reduce')
        assert.equal(await style('.template-card', 'transitionDuration'), '0s')
        await motion('no-preference')
        assert.notEqual(await style('.template-card', 'transitionDuration'), '0s')

        // Leave later sections an empty template library: revoke the references, then drop this disposable database's audit-kept rows.
        php(String.raw`
foreach (DB::table('research_sources')->where('brand_id', '${brandId}')->get() as $source) App\Services\Research::remove($source);
DB::table('schedule_occurrences')->delete();
DB::table('schedule_targets')->delete();
DB::table('template_schedules')->delete();
DB::table('studio_connections')->where('platform', 'tiktok')->where('label', 'TikTok MY')->delete();
DB::table('template_operations')->delete();
DB::table('template_families')->delete();
DB::table('reference_templates')->delete();`)
        await page.goto(base)
        await heading('Overview')
        await fit(1280)
        console.log('Templates: sidebar access at 1440/820/390, empty states and Clone shortcut in all six views, view membership and counts, query-string filters, portrait posters and private cover, long Malay title, missing metrics, action eligibility, revoked minimal record, keyboard detail, history, diff, restore appends, stale base conflict with comparison link, duplicate, archive and restore, reduced motion')
    }
    await motion('reduce')
    assert.equal(await style('.video .cover', 'transitionDuration'), '0s')
    const title = 'Oyen ' + 'x'.repeat(95)
    await addDraft(title)
    await page.goto(base + '/videos')
    await heading('Videos')
    const edit = async () => {
        await click('.video')
        await button('Edit draft')
        await visible('dialog input')
    }
    await edit()
    assert.equal(await style('dialog[open]', 'animationName'), 'none')
    await page.keyboard.press('Escape')
    await page.waitForSelector('dialog[open]', { hidden: true })
    await motion('no-preference')
    await page.hover('.video')
    assert.equal(await style('.video .cover', 'transitionDuration'), '0.13s')
    await edit()
    assert.equal(await style('dialog[open]', 'animationName'), 'studio-enter')
    if (shots) {
        await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished)))
        await page.screenshot({ path: shots + '/dialog.png' })
    }
    await page.keyboard.press('Escape')
    await page.waitForSelector('dialog[open]', { hidden: true })
    await page.reload()
    await click('.video')
    await button('Edit draft')
    await visible('dialog input')
    await page.click('dialog input', { clickCount: 3 })
    await page.keyboard.type('New title')
    await button('Save draft')
    await page.waitForFunction(
        () =>
            document.querySelector('.video strong')?.innerText === 'New title',
    )
    console.log('Create, reload, edit')
    await click('.video')
    await button('Edit draft')
    await visible('dialog input')
    php(
        "DB::table('drafts')->update(['revision'=>3,'title'=>'Changed elsewhere']);",
    )
    await page.type('dialog input', ' unsaved')
    await button('Save draft')
    await visible('dialog [role=alert]')
    assert(
        (await page.$eval('dialog input', (el) => el.value)).includes(
            'unsaved',
        ),
    )
    await button('Discard edits and reload latest drafts')
    await page.waitForFunction(
        () =>
            document.querySelector('.video strong')?.innerText ===
            'Changed elsewhere',
    )
    await page.type('[type=search]', 'absent')
    await visible('.empty')
    await page.reload()
    await visible('.empty')
    await page.click('[type=search]', { clickCount: 3 })
    await page.keyboard.press('Backspace')
    await visible('.video')
    console.log('Stale update, search, deep link')
    const [first, second] = await page.$$eval('aside select option', (os) =>
        os.map((o) => o.value),
    )
    await page.select('aside select', second)
    await heading('Overview')
    assert.equal(await page.$eval('aside select', (el) => el.value), second)
    assert(
        !(await page.$eval('main', (el) => el.innerText)).includes(
            'Changed elsewhere',
        ),
    )
    await page.select('aside select', first)
    await page.waitForFunction(
        () =>
            document.querySelector('.video strong')?.innerText ===
            'Changed elsewhere',
    )
    await click('.video')
    await button('Archive draft')
    await page.waitForFunction(() =>
        document.querySelector('.video .meta')?.innerText.includes('Archived'),
    )
    await click('.video')
    await button('Restore draft')
    await page.waitForFunction(() =>
        document.querySelector('.video .meta')?.innerText.includes('Draft'),
    )
    await click('.video')
    await button('Delete draft')
    await visible('dialog .modal p')
    await page.keyboard.press('Escape')
    await page.waitForSelector('dialog[open]', { hidden: true })
    await click('.video')
    await button('Delete draft')
    await button('Delete draft')
    await visible('.video .cover[style]')
    await page.waitForFunction(
        () =>
            !document.querySelector('dialog[open]') &&
            document.querySelector('.video strong')?.innerText !==
                'Changed elsewhere',
    )
    console.log('Brand isolation, archive, restore and delete')
    const count = () =>
        Number(php("echo DB::table('drafts')->count();").toString())
    await page.goto(base + '/settings')
    await heading('Settings')
    await button('Run worker check')
    await page.waitForFunction(() =>
        document
            .querySelector('.checks')
            ?.innerText.includes('completed'),
    )
    const traces = php(
        "echo DB::table('studio_events')->where('action','like','workflow.%')->distinct()->count('trace_id'), ' ', DB::table('studio_events')->where('action','like','workflow.%')->count();",
    ).toString()
    assert.equal(traces, '1 2')
    console.log('Worker check shares one trace with its result')
    // P2.08: owner controls in Settings, spending settings, run detail.
    const text = (sel) => page.$eval(sel, (el) => el.innerText)
    const pressed = (name) =>
        page.$$eval(
            '.controls button',
            (bs, n) => bs.find((b) => b.innerText.trim() === n)?.ariaPressed,
            name,
        )
    assert.equal(await pressed('Freeze spending'), 'false')
    await click('[role=switch]')
    await page.waitForFunction(() => document.querySelector('[role=switch]')?.checked)
    await page.click('[name=cap]', { clickCount: 3 })
    await page.keyboard.type('5')
    await button('Save ceiling')
    await page.waitForFunction(() =>
        document.querySelector('[aria-label="This month"]')?.innerText.includes('RM 5.00'),
    )
    await button('Overview')
    await heading('Overview')
    await page.select('.runs select', 'fixture-priced')
    await button('Generate Oyen fixture brief')
    await page.waitForFunction(() =>
        document.querySelector('.run')?.innerText.includes('Approve this paid attempt'),
    )
    await button('Approve one attempt up to RM 4.00')
    await page.waitForFunction(() =>
        /Settled\s+RM 3\.00/.test(document.querySelector('.run')?.innerText),
    )
    const detail = await text('.run')
    for (const part of [
        /Stage\s+Scriptwriter/,
        /Attempt\s+1/,
        /Wait reason\s+Approval required/,
        /Reserved\s+RM 0\.00/,
        /Settled\s+RM 3\.00/,
        /Remaining\s+RM 2\.00/,
        /Latest event\s+spend\.approve · success/,
        /Next safe action: Approve this paid attempt, or cancel the run/,
    ])
        assert.match(detail, part)
    if (shots) {
        await page.screenshot({ path: shots + '/runs-1280.png', fullPage: true })
        await fit(390)
        await page.screenshot({ path: shots + '/runs-390.png', fullPage: true })
        await fit(1280)
    }
    await button('Cancel run')
    await page.waitForFunction(() =>
        document.querySelector('.run b[data-state]')?.innerText === 'cancelled',
    )
    await page.select('.runs select', 'fixture-1')
    await button('Generate Oyen fixture brief')
    await page.waitForFunction(() =>
        document.querySelector('.run b[data-state]')?.innerText === 'completed',
    )
    assert.match(await text('.run'), /Brief\s+accepted/)
    console.log('Paid attempt approved, money shown separately, cancel, free brief accepted')
    await click('.import summary')
    const brief = JSON.parse(
        php(
            "echo DB::table('briefs')->where('state','accepted')->orderByDesc('created_at')->value('envelope');",
        ).toString(),
    )
    brief.payload.shots[1].start_ms = 2200
    await page.$eval(
        '.import textarea',
        (el, v) => {
            const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
            set.call(el, v)
            el.dispatchEvent(new Event('input', { bubbles: true }))
        },
        JSON.stringify({ schema: 'brief.v1', source_ids: brief.source_ids.slice(0, 1), payload: brief.payload }),
    )
    await button('Validate and import')
    await page.waitForFunction(() =>
        document.querySelector('.import [role=alert]')?.innerText.includes('TIMELINE_GAP'),
    )
    console.log('Manual import rejected with the shared validator')
    assert.equal(await page.$('.controls'), null, 'stop controls live in Settings only')
    await page.goto(base + '/settings')
    await heading('Settings')
    for (const [name, on, banner] of [
        ['Freeze spending', 'Unfreeze spending', 'Spending frozen'],
        ['Pause all work', 'Resume work', 'All work paused'],
    ]) {
        await button(name)
        await page.waitForFunction(
            (n) => [...document.querySelectorAll('.controls button')].some((b) => b.innerText.trim() === n && b.ariaPressed === 'true'),
            {},
            on,
        )
        assert.match(await text('.context .halted'), new RegExp(banner))
    }
    await button('Videos')
    await heading('Videos')
    assert.match(await text('.context .halted'), /Spending frozen · All work paused/)
    await click('.context .halted')
    await heading('Settings')
    await button('Unfreeze spending')
    await page.waitForFunction(() => !document.querySelector('.context .halted')?.innerText.includes('Spending'))
    await button('Resume work')
    await page.waitForFunction(() => !document.querySelector('.context .halted'))
    const audit = php(
        "echo DB::table('studio_events')->whereIn('action',['spending.freeze','spending.unfreeze','work.pause','work.resume'])->where('result','success')->distinct()->count('trace_id');",
    ).toString()
    assert.equal(audit, '4')
    await page.goto(base + '/settings')
    await heading('Settings')
    console.log('Freeze and pause from Settings, flagged on every screen, audited with traces')
    await page.click('input[type=checkbox]')
    const before = count()
    await button('Overview')
    await heading('Overview')
    await visible('.metrics')
    assert.match(
        await page.$eval('.metric .source', (el) => el.innerText),
        /Example · 12 Dec 2026/,
    )
    assert.match(
        await page.$eval('.chart .source', (el) => el.innerText),
        /Example data/,
    )
    const now = await page.$eval('.plot', (el) => el.ariaValueNow)
    await page.focus('.plot')
    await page.keyboard.press('ArrowLeft')
    assert.notEqual(await page.$eval('.plot', (el) => el.ariaValueNow), now)
    if (shots) await page.screenshot({ path: shots + '/demo-1280.png', fullPage: true })
    await page.focus('.video:has(.example)')
    await page.keyboard.press('Enter')
    await visible('dialog[open] .example-note')
    const actions = await page.$$eval('dialog[open] button', (bs) =>
        bs.map((b) => b.innerText.trim()).filter(Boolean),
    )
    assert.deepEqual(actions, [])
    await page.keyboard.press('Escape')
    await page.waitForSelector('dialog[open]', { hidden: true })
    assert(
        await page.evaluate(() =>
            document.activeElement?.matches('.video:has(.example)'),
        ),
        'Focus did not return to the card: ' +
            (await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120))),
    )
    assert.equal(count(), before)
    console.log('Demo cards labelled, read-only, focus returns, chart keys')
    await button('Analytics')
    await heading('Analytics')
    await page.goBack()
    await heading('Overview')
    await page.goForward()
    await heading('Analytics')
    await button('Settings')
    await heading('Settings')
    await page.click('input[type=checkbox]')
    await button('Overview')
    await heading('Overview')
    await visible('.figures')
    if (shots) {
        await page.screenshot({ path: shots + '/live-1280.png', fullPage: true })
        await fit(390)
        await page.screenshot({ path: shots + '/live-390.png', fullPage: true })
        await page.goto(base + '/settings')
        await heading('Settings')
        await page.screenshot({ path: shots + '/settings-390.png', fullPage: true })
        await fit(1280)
    }
    console.log('Back and forward navigation, demo off again')
    await page.goto(base+'/research')
    await heading('Research')
    await button('Add reference')
    const field = name => '.intake [name='+name+']'
    await page.type(field('title'),'Roti stall opening')
    await page.type(field('url'),'https://www.youtube.com/watch?v=abcd1234&feature=discard')
    await page.type(field('notes'),'<b>Start with the flip</b>')
    await page.type(field('provenance'),'Owner observation')
    await page.type(field('competitor'),'Market Stories')
    for(const [name,value] of [['observed_on','2026-01-01'],['expires_on','2099-01-01']]){
        await page.$eval(field(name),(el,date)=>el.value=date,value)
    }
    await click(field('verified'))
    await page.type(field('views'),'1234')
    await page.type(field('fit'),'70')
    await page.type(field('growth'),'90')
    for(const width of [1280,390,320]){
        await fit(width)
        if(shots) await page.screenshot({path:shots+'/intake-'+width+'.png',fullPage:true})
    }
    await button('Save reference')
    await visible('.reference')
    assert.match(await text('.reference'), /<b>Start with the flip<\/b>/)
    assert(!((await text('.reference')).includes('discard')))
    assert.match(await text('.opportunity'),/80\/100/)
    for(const width of [1280,768,390,320]){
        await fit(width)
        if(shots) await page.screenshot({path:shots+'/research-'+width+'.png',fullPage:true})
    }
    await button('Remove')
    await button('Confirm removal')
    await visible('.research-empty')
    await fit(1280)
    console.log('Research bookmark, plain text, scored snapshot and removal')
    // Seed into the brand the page shows. The default brand is the first by UUID, which varies per run.
    const active = await page.$eval('aside select', (el) => el.value)
    php(String.raw`
$brand=DB::table('brands')->where('id','${active}')->sole();
$user=DB::table('users')->value('id');
$source=App\Services\Research::record($brand,$user,['title'=>'Café sketch notes','method'=>'notes','platform'=>'Other','notes'=>'Serious waiter, absurd order','purpose'=>'analysis','provenance'=>'Owner','observed_on'=>today()->toDateString(),'expires_on'=>today()->addDays(5)->toDateString()]);
$analysis=App\Services\ReferenceAnalysis::analyze($brand,$user,$source,['narrative'=>['premise'=>'A serious pet waiter receives an absurd order','character'=>'A dog waiter','action'=>'takes an impossible coffee order','location'=>'a corner café','payoff'=>'serves an empty cup with pride']]);
App\Services\ReferenceTemplates::create($brand,$user,$analysis,['hook'=>'Open on a worker mid-task as an absurd request lands','audience'=>'Pet comedy viewers','format'=>'AI Pet Comedy','platform'=>'TikTok','beats'=>['Calm worker','Absurd request escalates','Dry payoff'],'parameters'=>['duration_ms'=>[10000,15000],'shots'=>[3,5],'hook_ms'=>[0,1500]]]);
`)
    await page.reload()
    await page.waitForSelector('.template',{visible:true,timeout:10000})
    assert.match(await text('.analysis'), /Metadata only/)
    assert.match(await text('.template'), /Needs review/)
    assert.equal((await page.$$('.premises li')).length, 3)
    assert.equal(await page.$('.premises button'), null)
    for(const width of [1280,390,320]){
        await fit(width)
        if(shots) await page.screenshot({path:shots+'/templates-'+width+'.png',fullPage:true})
    }
    await fit(1280)
    await page.type('.template-review textarea','New characters, places and payoffs')
    await button('Approve for new projects')
    await page.waitForFunction(()=>document.querySelector('.template')?.textContent.includes('Approved'),{timeout:10000})
    await page.click('.premises button')
    await page.waitForFunction(()=>location.pathname.startsWith('/projects/'),{timeout:10000})
    assert.match(page.url(), /\/projects\/[0-9a-f-]{36}$/)
    await page.goto(base+'/research')
    await visible('.premises a')
    console.log('Reference analysis, template review and project start')
    await page.goto(base)
    await heading('Overview')
    await addDraft('Oyen at the roti stall')
    await page.goto(base+'/videos')
    await heading('Videos')
    await click('.video')
    await button('Open free project')
    await heading('Project')
    await button('Generate fixture brief')
    await button('Choose a hook')
    await click('input[value=h2]')
    await page.click('[name=hook_text]',{clickCount:3})
    await page.keyboard.type('A paw, a pan, a perfect flip.')
    await page.type('[name=reason]','Lead with the action.')
    for (const width of [1280,768,390,320]) {
        await fit(width)
        if (shots) await page.screenshot({path:shots+'/project-'+width+'.png',fullPage:true})
    }
    await button('Save script version')
    await visible('.history-entry')
    await page.reload()
    await button('Script')
    assert.match(await text('.history-entry'), /perfect flip/)
    await button('Storyboard')
    await visible('.history-entry h4')
    await button('Assets')
    assert.match(await text('.stage-content'), /rights-cleared/)
    await button('Review')
    assert.match(await text('.stage-content'), /rendered cut/)
    if (process.env.RENDER_FIXTURE==='1') {
        await fit(1280)
        await click('.stages button:nth-child(4)')
        await button('Authorize free render')
        await page.waitForFunction(()=>document.querySelector('.take-grid video') || document.querySelector('.stage-content [role=alert]') || document.querySelector('iframe'),{timeout:210000})
        assert(await page.$('.take-grid video'), 'Render failed before take review')
        const takeIds = () => php("echo json_encode(DB::table('scenes')->orderBy('position')->pluck('selected_take_id'));").toString()
        const first=JSON.parse(takeIds())
        assert.equal(new Set(first).size,5)
        await page.select('.stage-content select','2')
        await page.type('input[name=defect]','Tighter reaction shot')
        await button('Regenerate this scene')
        await page.waitForFunction(()=>document.querySelectorAll('.take-grid video').length===2,{timeout:150000})
        const second=JSON.parse(takeIds())
        assert.deepEqual(first.map((id,i)=>id===second[i]),[true,true,false,true,true])
        await page.select('.stage-content select','2')
        await page.waitForFunction(()=>[...document.querySelectorAll('.take-grid video')].every(v=>v.readyState>=2))
        for(const width of [1280,390,320]){
            await fit(width)
            if(shots) await page.screenshot({path:shots+'/takes-'+width+'.png',fullPage:true})
        }
        await click('.stages button:nth-child(5)')
        await page.waitForFunction(()=>document.querySelector('.cut-preview video')?.duration===12)
        await page.$eval('.cut-preview video',async video=>{await video.play();video.pause()})
        for(const width of [1280,768,390,320]){
            await fit(width)
            if(shots) await page.screenshot({path:shots+'/review-'+width+'.png',fullPage:true})
        }
        await page.$$eval('.cut-check input',boxes=>boxes.forEach(b=>b.click()))
        await button('Confirm review')
        await visible('.stage-content a[download]')
        const exported=await page.$eval('.stage-content a[download]',async a=>{const r=await fetch(a.href);return [r.status,r.headers.get('content-type'),(await r.blob()).size]})
        assert.equal(exported[0],200)
        assert.equal(exported[1],'video/mp4')
        assert(exported[2]>10000)
        console.log('Rendered and repaired one scene, played master, simulated checklist and private export')
    }
    const projectUrl = page.url().split('?')[0]
    // Delivery. Without the render drill, seed a reviewed stand-in cut so the release flow can run.
    const seeded = php(String.raw`
$script = DB::table('script_versions')->latest('version')->first();
if (DB::table('fixture_cuts')->where('script_id', $script->id)->where('state', 'ready')->whereNotNull('reviewed_at')->exists()) { echo ''; return; }
$folder = (string) Illuminate\Support\Str::uuid();
$dir = storage_path("app/private/fixtures/$folder");
Illuminate\Support\Facades\File::ensureDirectoryExists($dir);
file_put_contents("$dir/master.mp4", random_bytes(8192));
file_put_contents("$dir/cover.png", random_bytes(512));
$beat = fn ($i) => ['take' => (string) Illuminate\Support\Str::uuid(), 'clip' => "shot-$i.mp4", 'caption' => '', 'reuse' => false, 'sha256' => str_repeat('0', 64)];
DB::table('fixture_cuts')->insert(['id' => (string) Illuminate\Support\Str::uuid(), 'script_id' => $script->id, 'user_id' => 1, 'trace_id' => (string) Illuminate\Support\Str::uuid(),
  'attempt' => 1, 'state' => 'ready', 'folder' => $folder, 'reviewed_at' => now(), 'review' => json_encode(['checks' => App\Services\Cuts::CHECKS]), 'created_at' => now(), 'updated_at' => now(),
  'manifest' => json_encode(['master' => ['sha256' => hash_file('sha256', "$dir/master.mp4"), 'frames' => 360, 'fps' => 30, 'width' => 1080, 'height' => 1920, 'audio_hz' => 48000, 'loudness_lufs' => '-16', 'freeze_warning' => false],
    'cover_sha256' => hash_file('sha256', "$dir/cover.png"), 'beats' => array_map($beat, range(0, 4))])]);
echo $folder;`).toString().trim()
    try {
        await fit(1280)
        await page.goto(base + '/accounts')
        await heading('Accounts')
        assert.match(await text('.accounts'), /Simulated Google server/)
        await button('Connect YouTube')
        await page.waitForFunction(() => document.querySelector('.account-confirm'), { timeout: 10000 })
        assert.match(await text('.account-confirm'), /UCsimOyenStudio000000001/)
        for (const width of [1280, 390]) {
            await fit(width)
            if (shots) await page.screenshot({ path: shots + '/accounts-pending-' + width + '.png', fullPage: true })
        }
        await fit(1280)
        await button('Bind Oyen Studio (simulated)')
        await page.waitForFunction(() => !document.querySelector('.account-confirm') && document.querySelector('.accounts')?.textContent.includes('connected'))
        await page.goto(projectUrl + '?stage=delivery')
        await heading('Project')
        await page.waitForFunction(() => document.querySelector('.stages [aria-current]')?.textContent.includes('Delivery'))
        const release = async (route) => {
            const count = await page.$$eval('.release', (r) => r.length)
            await page.click('.delivery form input[name=route][value=' + route + ']')
            await page.type('.delivery form input[name=disclosure_notes]', 'Animated cat. Disclose as altered content.')
            await button('Create release package')
            await page.waitForFunction((n) => document.querySelectorAll('.release').length === n + 1, {}, count)
            await page.$eval('.release:first-of-type .cut-check input', (box) => box.click())
            await button('Approve release')
            await page.waitForFunction(() => document.querySelector('.release:first-of-type .release-state')?.textContent === 'Approved')
        }
        await release('manual')
        const pack = await page.$eval('.release:first-of-type a[download]', async (a) => {
            const r = await fetch(a.href)
            return [r.status, r.headers.get('content-type'), (await r.blob()).size]
        })
        assert.deepEqual(pack.slice(0, 2), [200, 'application/zip'])
        assert(pack[2] > 8192)
        await page.reload()
        await page.waitForFunction(() => document.querySelector('.release:first-of-type .release-state')?.textContent === 'Awaiting owner upload')
        for (const width of [1280, 768, 390, 320]) {
            await fit(width)
            if (shots) await page.screenshot({ path: shots + '/handoff-' + width + '.png', fullPage: true })
        }
        await fit(1280)
        await page.$$eval('.release:first-of-type fieldset .cut-check input', (boxes) => boxes.forEach((b) => b.click()))
        await page.type('.release input[name=url]', 'https://youtube.com/shorts/AbCdEfGhIj0')
        await page.type('.release input[name=channel_id]', 'UCownerChannel0000000001')
        await page.type('.release input[name=video_id]', 'AbCdEfGhIj0')
        await page.$eval('.release input[name=published_at]', (input) => {
            const d = new Date(Date.now() - 60000)
            input.value = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
        })
        await button('Record upload')
        await page.waitForFunction(() => document.querySelector('.release:first-of-type .release-state')?.textContent === 'Confirmed')
        assert.match(await text('.release:first-of-type .release-outcome'), /AbCdEfGhIj0[\s\S]*private[\s\S]*Owner checked YouTube Studio/)
        await release('youtube')
        await button('Send private upload')
        await page.waitForFunction(() => document.querySelector('.release:first-of-type .release-state')?.textContent === 'Processing')
        await button('Check with YouTube')
        await page.waitForFunction(() => document.querySelector('.release:first-of-type .release-state')?.textContent === 'Processing')
        await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.innerText.trim() === 'Check with YouTube' && !b.disabled))
        await button('Check with YouTube')
        await page.waitForFunction(() => document.querySelector('.release:first-of-type .release-state')?.textContent === 'Confirmed')
        assert.match(await text('.release:first-of-type .release-outcome'), /private[\s\S]*YouTube API status/)
        for (const width of [1280, 768, 390, 320]) {
            await fit(width)
            if (shots) await page.screenshot({ path: shots + '/delivery-' + width + '.png', fullPage: true })
        }
        const state = JSON.parse(php(String.raw`echo json_encode([DB::table('publications')->where('state','confirmed')->pluck('route')->sort()->values(), count(App\Providers\FakeYouTube\Server::videos()), DB::table('publication_attempts')->count(), DB::table('studio_events')->whereIn('action',['release.approve','release.handoff','release.confirm','release.submit','account.bind'])->where('result','success')->count()]);`).toString())
        assert.deepEqual(state, [['manual', 'youtube'], 1, 1, 6])

        // Phases 6 and 7: recorded evidence on Analytics. Synthetic owner-reported counts only.
        await page.goto(base + '/analytics')
        await heading('Analytics')
        await page.waitForFunction(() => document.querySelectorAll('.insights-table tbody tr').length === 2)
        assert.match(await text('.insights-summary'), /2 releases · 0 with a report/)
        assert.match(await text('.insights-table tbody'), /No report yet/)
        const rowWith = await page.evaluate(() => [...document.querySelectorAll('.insights-table tbody tr')].findIndex((tr) => tr.textContent.includes('UCownerChannel')) + 1)
        assert(rowWith > 0, 'The manual release is listed')
        const row = `.insights-table tbody tr:nth-child(${rowWith})`
        await page.click('.insights-report summary')
        const option = await page.$$eval('.insights-report select[name=publication] option', (os) => os.find((o) => o.textContent.includes('UCownerChannel'))?.value)
        assert(option, 'The manual release can be reported on')
        await page.select('.insights-report select[name=publication]', option)
        const form = '.insights-report form'
        await page.$eval(form + ' input[name=observed_at]', (input) => {
            const d = new Date()
            input.value = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
        })
        await page.type(form + ' input[name=starts]', '1200')
        await page.type(form + ' input[name=shares]', '24')
        await page.type(form + ' input[name=provenance]', 'Synthetic browser fixture, not real Studio data')
        await button('Save report')
        await page.waitForFunction(() => document.querySelector('.insights-summary')?.textContent.includes('1 with a report'))
        assert.match(await text(row), /Owner reported[\s\S]*1,200[\s\S]*Unknown[\s\S]*24[\s\S]*2\.00%/)
        await button('Refresh due metrics')
        await page.waitForFunction(() => document.querySelector('.insights-summary')?.textContent.includes('last refresh'))
        await page.click('.insights-register summary')
        await page.type('.insights-register input[name=key]', 'END1')
        await page.type('.insights-register input[name=question]', 'With the roti flip kept, does a surprise reversal ending beat a silent refusal?')
        await page.type('.insights-register input[name=variant_a]', 'Silent refusal ending')
        await page.type('.insights-register input[name=variant_b]', 'Surprise reversal ending')
        await page.$eval('.insights-register input[name=decision_on]', (input) => {
            input.value = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
        })
        await button('Register and freeze')
        await page.waitForFunction(() => document.querySelector('.insights-experiment')?.textContent.includes('END1'))
        assert.match(await text('.insights-experiment'), /No eligible pairs yet[\s\S]*Share rate at 7 d[\s\S]*0 complete pairs of 3 needed/)
        for (const width of [1280, 768, 390, 320]) {
            await fit(width)
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
            assert(overflow <= 0, `Analytics overflows by ${overflow}px at ${width}px`)
            if (shots) await page.screenshot({ path: shots + '/analytics-' + width + '.png', fullPage: true })
        }
        await fit(1280)
        const learned = JSON.parse(php(String.raw`echo json_encode([DB::table('metric_reports')->where('source','owner_reported')->count(), DB::table('experiments')->where('key','END1')->value('state'), DB::table('studio_events')->whereIn('action',['metrics.report','experiment.register'])->where('result','success')->count()]);`).toString())
        assert.deepEqual(learned, [1, 'registered', 2])
        console.log('Analytics: owner-reported counts with provenance, unknown kept, metric refresh, frozen follow-up hypothesis at four widths')

        await page.goto(base + '/accounts')
        await button('Disconnect')
        await button('Revoke and hold queued releases')
        await page.waitForFunction(() => document.querySelector('.accounts')?.textContent.includes('disconnected'))
        for (const width of [1280, 390]) {
            await fit(width)
            if (shots) await page.screenshot({ path: shots + '/accounts-' + width + '.png', fullPage: true })
        }
        await fit(1280)
        console.log('Accounts connect and bind, manual hand-off package and owner record, simulated private API upload, processing check and disconnect')
    } finally {
        if (seeded) rmSync(resolve('storage/app/private/fixtures/' + seeded), { recursive: true, force: true })
    }
    await page.goto(base)
    await heading('Overview')
    console.log('Project stages, edited hook, reason and persisted storyboard')
    for (const w of [768, 390, 320]) {
        await fit(w)
        await click('.menu')
        if (shots && w === 390) {
            await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished)))
            await page.screenshot({ path: shots + '/drawer.png' })
        }
        await click('.drawer nav > div:nth-child(3) a')
        await heading('Videos')
        await fit(w)
        await click('.menu')
        await click('.drawer nav > div:first-child a')
        await heading('Overview')
    }
    await click('.menu')
    await click('.drawer .profile')
    await click('.drawer .signout')
    await visible('input[name=password]')
    await page.goto(base)
    await visible('input[name=password]')
    assert.deepEqual(errors, [])
    console.log('Mobile navigation, sign-out, guest redirect')
} finally {
    await browser?.close()
    server?.kill()
    rmSync(tmp, { recursive: true, force: true })
}
