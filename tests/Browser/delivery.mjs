// Delivery evidence and recommendations (PLAN2-30/31). Run from the project root after npm run build.
// Use PUPPETEER_MODULE to supply an external Puppeteer module and CHROMIUM_PATH for system Chromium.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'

const { default: puppeteer } = await import(process.env.PUPPETEER_MODULE || 'puppeteer')
assert(!existsSync('public/hot'), 'Stop the Vite dev server first')
assert(existsSync('public/build/manifest.json'), 'Run npm run build')
const tmp = mkdtempSync(resolve('storage/app/private/check-'))
const env = {
    ...process.env,
    LARAVEL_STORAGE_PATH: tmp,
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
    OUTBOUND_PAUSED: 'false',
    LEARNING_MIN_EPISODES: '2',
    TOPIC_FETCH: 'false',
    DELIVERY_SEED: '1',
    BROWSER_PASSWORD: randomBytes(24).toString('hex'),
}
const run = (args) => execFileSync('php', args, { env, stdio: ['ignore', 'pipe', 'pipe'] })
let browser, server
try {
    for (const dir of ['framework/views', 'framework/cache', 'framework/sessions', 'app/private', 'logs'])
        mkdirSync(tmp + '/' + dir, { recursive: true })
    writeFileSync(env.DB_DATABASE, '', { mode: 0o600 })
    run(['artisan', 'migrate', '--force'])
    run(['vendor/bin/phpunit', '--filter', 'test_seed', 'tests/Browser/DeliverySeed.php'])
    const { revision } = JSON.parse(readFileSync(tmp + '/seed.json', 'utf8'))
    server = spawn('php', ['-d', 'variables_order=EGPCS', '-S', '127.0.0.1:0', resolve('vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php')], {
        cwd: resolve('public'),
        env,
        stdio: ['ignore', 'ignore', 'pipe'],
    })
    const [start] = await once(server.stderr, 'data')
    const base = String(start).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
    assert(base, String(start))
    server.stderr.resume()
    browser = await puppeteer.launch({
        executablePath: process.env.CHROMIUM_PATH,
        userDataDir: tmp + '/profile',
        args: process.env.CHROMIUM_NO_SANDBOX === '1' ? ['--no-sandbox'] : [],
    })
    const page = await browser.newPage()
    page.setDefaultTimeout(15000)
    await page.emulateTimezone('UTC')
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
        if (r.status() >= 400) console.warn(r.status(), r.url())
    })
    const visible = (sel) => page.waitForSelector(sel, { visible: true })
    const has = (sel, text) =>
        page.waitForFunction((s, t) => document.querySelector(s)?.innerText.includes(t), {}, sel, text)
    const text = (sel) => page.$eval(sel, (e) => e.innerText)
    const rows = () =>
        page.$$eval('.attribution tbody tr', (all) =>
            all.map((r) => [...r.cells].map((c) => c.innerText.replace(/\s+/g, ' ').trim())),
        )
    const enter = async (scope, label) => {
        const target = await page.waitForFunction(
            (s, t) =>
                [...document.querySelectorAll(`${s} button, ${s} summary`)].find(
                    (b) => b.offsetWidth && !b.disabled && b.innerText.trim().startsWith(t),
                ),
            {},
            scope,
            label,
        )
        await target.focus()
        await page.keyboard.press('Enter')
    }
    const fill = (sel, value) =>
        page.$eval(
            sel,
            (e, v) => {
                e.value = v
            },
            value,
        )
    const shot = async (selector, name) => {
        if (!process.env.SCREENSHOT_DIR) return
        await (await page.$(selector)).screenshot({ path: `${process.env.SCREENSHOT_DIR}/delivery-${name}.png` })
    }
    const widths = async (selector, name) => {
        for (const width of [1440, 820, 390]) {
            await page.setViewport({ width, height: 900 })
            await page.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth)
            // Narrow layouts of the template editor keep the history behind the Chat tab.
            await page.$$eval('.ref-tabs button', (tabs) => tabs.find((t) => t.offsetWidth && t.innerText.trim() === 'Chat')?.click())
            await page.waitForSelector(selector, { visible: true })
            await shot(selector, `${name}-${width}`)
        }
        await page.setViewport({ width: 1440, height: 900 })
    }

    await page.setViewport({ width: 1440, height: 900 })
    await page.goto(base)
    await visible('[name=email]')
    await page.type('[name=email]', 'test@example.test')
    await page.type('[name=password]', env.BROWSER_PASSWORD)
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelector('h1')?.innerText === 'Overview')

    // Two masters and six intents reconcile; simulated numbers stay apart and no profit is claimed.
    await page.goto(base + '/analytics')
    await visible('.attribution tbody tr')
    await has('.attribution', '2 masters · 6 delivery intents · 4 manual · reconciled')
    let table = await rows()
    assert.equal(table.length, 2, 'one revision and the total')
    assert.match(table[0][0], /^Revision 1/)
    assert.deepEqual(table[1].slice(1, 6), ['6', '1 real · 1 simulated · 4 missing', '300', '999,999', '12'])
    assert.match(table[1][6], /No real profit claim 4 of 6 releases have no report/)

    // Keyboard: the arrow keys move through revision, topic, account and age.
    await page.focus('.attribution-group input[value=revision]')
    for (const [dimension, count] of [['topic', 3], ['account', 4], ['age', 3]]) {
        await page.keyboard.press('ArrowRight')
        await page.waitForFunction((v) => document.activeElement?.value === v && document.activeElement.checked, {}, dimension)
        table = await rows()
        assert.equal(table.length, count, `${dimension}: ${JSON.stringify(table)}`)
    }
    assert(table.some((r) => r[0] === 'No report' && r[1] === '4'))

    // Owner reports for both TikTok releases, entered by keyboard. Replays are recognised.
    const day = new Date(Date.now() + 8 * 3600e3 - 3 * 86400e3).toISOString().slice(0, 10)
    const after = new Date(Date.now() - 3600e3).toISOString().slice(0, 16)
    await enter('.attribution-report', 'Report numbers')
    const options = await page.$$eval('.attribution-report select[name=delivery] option', (o) =>
        o.filter((x) => x.textContent.startsWith('Tiktok')).map((x) => x.value),
    )
    assert.equal(options.length, 2)
    const report = async (slot, values, expected) => {
        await page.select('.attribution-report select[name=delivery]', options[slot])
        await fill('.attribution-report [name=published_at]', `${day}T${slot ? '12:00' : '04:00'}`)
        await fill('.attribution-report [name=observed_at]', after)
        for (const [name, value] of Object.entries(values)) await fill(`.attribution-report [name=${name}]`, value)
        await fill('.attribution-report [name=provenance]', 'TikTok Studio, checked by the owner')
        await page.focus('.attribution-report [name=provenance]')
        await page.keyboard.press('Enter')
        await has('.attribution-report [aria-live]', expected)
    }
    const first = { views: '1200', likes: '80', completion: '30', revenue: '40.00', cost: '12.50' }
    await report(0, first, 'Report saved.')
    await report(0, first, 'already saved')
    await report(1, { views: '800', likes: '40', completion: '22.5', revenue: '10', cost: '5' }, 'Report saved.')
    await page.click('.attribution-group input[value=account] + span')
    await has('.attribution', 'MYR 32.50')
    table = await rows()
    const tiktok = table.find((r) => r[0].startsWith('Tiktok'))
    assert.match(tiktok[6], /^MYR 32\.50 Revenue minus cost from 2 real reports\./)
    assert(table.filter((r) => r !== tiktok).every((r) => r[6].startsWith('No real profit claim')), JSON.stringify(table))
    assert.match(table.find((r) => r[0].startsWith('Sains MY'))[6], /No real profit claim/)

    await enter('.attribution-readiness', 'Platform readiness')
    const readiness = await text('.attribution-readiness')
    for (const platform of ['YouTube', 'TikTok', 'Instagram', 'Facebook']) assert.match(readiness, new RegExp(platform))
    assert.match(readiness, /Simulated: /)
    assert.match(readiness, /Real: not ready/)
    await page.click('.attribution-group input[value=revision] + span')
    await widths('.attribution', 'analytics')

    // Refinement history: insufficient data, propose, assign, accept and roll back by keyboard.
    await page.goto(`${base}/templates/${revision}/refine`)
    await page.waitForSelector('.template-recommendations summary')
    await page.$eval('.template-recommendations', (e) => {
        for (let d = e.parentElement.closest('details'); d; d = d.parentElement.closest('details')) d.open = true
    })
    const panel = '.template-recommendations'
    await enter(panel, 'Recommendations')
    await has(panel, 'Version 1 is active.')
    const metric = async (value) => {
        const select = await page.waitForFunction(() =>
            [...document.querySelectorAll('.template-recommendations select')].find((s) => [...s.options].some((o) => o.value === 'completion_bp')),
        )
        await select.select(value)
    }
    await metric('average_view_ms')
    await has(panel, 'Insufficient data: 0 of 2 episodes')
    assert.equal(await page.$eval(`${panel} form button`, (b) => b.disabled), true)
    await metric('completion_bp')
    await has(panel, '2 episodes have mature real reports.')
    await page.type(`${panel} [name=value]`, 'Open with a surprising measurement about {topic}')
    await page.type(`${panel} [name=rationale]`, 'Completion is low; test a more concrete opening.')
    await enter(panel, 'Propose recommendation')
    await has(`${panel} article`, 'proposed · 2 episodes')
    const article = `${panel} article:first-of-type`
    await enter(panel, 'Create version B')
    await has(article, 'needs testing and approval')
    await page.click(`${article} form input[type=checkbox]`)
    await enter(panel, 'Approve B for testing')
    await has(article, 'Render a full test of version 2 first.')
    // The editor's originality review and full render, stood in for by the seed.
    run(['vendor/bin/phpunit', '--filter', 'test_sample', 'tests/Browser/DeliverySeed.php'])
    await enter(panel, 'Approve B for testing')
    await has(article, 'approved for testing only')
    await has(panel, 'Version 1 is active.')
    await enter(panel, 'Start experiment on scheduled episodes')
    await has(article, 'episode pairs assigned')
    await has(article, 'no evidence, 0 of 3 pairs.')
    await has(article, 'Accepting needs paired test evidence.')
    await page.type(`${article} input:not([type=checkbox])`, 'Ending this test early')
    assert.equal(
        await page.$$eval(`${article} button`, (all) => all.find((b) => b.innerText === 'Accept').disabled),
        true,
    )
    await widths(panel, 'recommendation')
    await enter(panel, 'Reject')
    await has(article, 'rejected ·')
    await has(article, 'unproduced slots are back on the active version')
    await has(article, 'restored as version 3')
    await has(panel, 'Version 1 is active.')
    await shot(panel, 'rejected')

    // Schedule advice needs no test: accept it and roll the decision back by keyboard.
    await page.$$eval(`${panel} form select`, (all) => {
        const change = all[0]
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(change, 'posting_time')
        change.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await metric('completion_bp')
    await page.type(`${panel} form [name=value]`, 'Publish the second slot at 19:00')
    await page.type(`${panel} form [name=rationale]`, 'Evening completion may be higher.')
    await enter(panel, 'Propose recommendation')
    await has(article, 'posting time')
    await page.type(`${article} input`, 'Worth trying')
    await enter(article, 'Accept')
    await has(article, 'accepted ·')
    await page.type(`${article} input`, 'Did not help')
    await enter(article, 'Roll back')
    await has(article, 'rolled back ·')

    assert.deepEqual(errors, [])
    console.log('Delivery: reconciliation, dimensions by keyboard, owner report and replay, profit claims, readiness, recommendation version B, test approval, experiment, blocked accept, reject, accept and rollback, 1440/820/390 passed')
} finally {
    await browser?.close()
    server?.kill()
    rmSync(tmp, { recursive: true, force: true })
}
