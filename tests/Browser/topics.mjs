// Topic queue (PLAN2-22/23). Run from the project root after npm run build. Use PUPPETEER_MODULE to
// supply an external Puppeteer module and CHROMIUM_PATH for system Chromium.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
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
    YOUTUBE_API_PUBLISHING: 'true',
    YOUTUBE_PUBLIC_RELEASE: 'false',
    OUTBOUND_PAUSED: 'false',
    TOPIC_HOSTS: 'stories.example',
    TOPIC_FETCH: 'false',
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
$app->useStoragePath(getenv('LARAVEL_STORAGE_PATH'));
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
if (DB::connection()->getDatabaseName() !== getenv('DB_DATABASE') || DB::connection()->getDriverName() !== 'sqlite') exit(2);
` + code,
        ],
        { env },
    )
let browser, server
try {
    for(const dir of ['framework/views','framework/cache','framework/sessions','app/private','logs'])mkdirSync(tmp+'/'+dir,{recursive:true})
    writeFileSync(env.DB_DATABASE, '', { mode: 0o600 })
    php(String.raw`
if (Artisan::call('migrate', ['--force'=>true]) !== 0) exit(3);
App\Services\OwnerProvisioner::create('Studio Owner','test@example.test',getenv('BROWSER_PASSWORD'));
$brand=DB::table('brands')->first();
use App\Services\Topics;
Topics::ingest($brand,null,[['title'=>'Why the sea tastes salty','language'=>'en'],['title'=>'How a kite stays up','language'=>'en'],['title'=>'Where rain comes from','language'=>'en']],'owner');
$news=Topics::source($brand,'news','Stories','https://stories.example/feed',48,'en');
Topics::ingest($brand,$news,[['title'=>'River levels fell after the weekend storms','url'=>'https://stories.example/river','published_at'=>now()->subHour()->toIso8601String()]]);
Topics::ingest($brand,null,[['title'=>'Clouds and their shadows','language'=>'en']],'ai');
Topics::reserve($brand,(string) Illuminate\Support\Str::uuid(),['kinds'=>['ai']]);
`)
    server = spawn('php', ['-d','variables_order=EGPCS','-S', '127.0.0.1:0', resolve('vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php')], {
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
    page.setDefaultTimeout(15000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
        if (r.status() >= 400) console.warn(r.status(), r.url())
    })
    const visible = (sel) => page.waitForSelector(sel, { visible: true })
    const press = async (name) => {
        const target = await page.waitForFunction(
            (text) =>
                [...document.querySelectorAll('.topic-queue button, .topic-queue summary')].find(
                    (b) => b.offsetWidth && !b.disabled && b.innerText.trim().startsWith(text),
                ),
            {},
            name,
        )
        await target.focus()
        await page.keyboard.press('Enter')
    }
    const titles = () =>
        page.$$eval('.topic-queue [data-topic] strong', (e) => e.map((x) => x.innerText))
    const status = (text) =>
        page.waitForFunction(
            (t) => document.querySelector('.topic-queue [aria-live]')?.innerText.includes(t),
            {},
            text,
        )
    const fit = async (width) => {
        await page.setViewport({ width, height: 840 })
        await page.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth)
    }
    const shot = async (name) => {
        if (!process.env.SCREENSHOT_DIR) return
        const panel = await page.$('.topic-queue')
        await panel.screenshot({ path: `${process.env.SCREENSHOT_DIR}/topics-${name}.png` })
    }
    await page.setViewport({ width: 1440, height: 900 })
    await page.goto(base)
    await visible('[name=email]')
    await page.type('[name=email]', 'test@example.test')
    await page.type('[name=password]', env.BROWSER_PASSWORD)
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelector('h1')?.innerText === 'Overview')
    await page.goto(base + '/calendar')
    await visible('.topic-queue summary')
    await press('Topic queue')
    await visible('.topic-queue [data-topic]')
    const first = ['Why the sea tastes salty', 'How a kite stays up', 'Where rain comes from']
    assert.deepEqual((await titles()).slice(0, 3), first)

    // Keyboard reorder: focus stays with the moved topic and the new position is announced.
    const down = 'button[aria-label="Move down: Why the sea tastes salty"]'
    await page.focus(down)
    await page.keyboard.press('Enter')
    await status('to position 2 of 3')
    await page.waitForFunction((sel) => document.activeElement === document.querySelector(sel), {}, down)
    assert.deepEqual((await titles()).slice(0, 3), [first[1], first[0], first[2]])
    await page.keyboard.press('Space')
    await status('to position 3 of 3')
    // At the end of the queue the same direction is disabled and focus moves to the other one.
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Move up: Why the sea tastes salty')
    assert.equal(await page.$eval(down, (b) => b.disabled), true)
    await page.reload()
    await visible('.topic-queue summary')
    await press('Topic queue')
    await visible('.topic-queue [data-topic]')
    assert.deepEqual((await titles()).slice(0, 3), [first[1], first[2], first[0]], 'order persists')

    // Held current event: citation and unverified claim are shown until the owner approves it.
    const panel = () => page.$eval('.topic-queue', (e) => e.innerText)
    assert.match(await panel(), /https:\/\/stories\.example\/river/)
    assert.match(await panel(), /Unverified · River levels fell/)
    await press('Approve after review')
    await page.waitForFunction(() => document.querySelector('.topic-queue').innerText.includes('Reviewed · River levels fell'))
    // Manual add, duplicate refusal and score explanations.
    await page.type('.topic-queue input[name=title]', 'How bees find flowers')
    await press('Add topic')
    await status('Queue updated.')
    await page.type('.topic-queue input[name=title]', 'How  BEES find flowers!')
    await press('Add topic')
    await page.waitForFunction(() => document.querySelector('.topic-queue [role=alert]')?.innerText.includes('already in the queue'))
    await press('Score topics')
    await status('Scores updated.')
    await page.$$eval('.topic-queue article details', (d) => (d[0].open = true))
    const why = await page.$eval('.topic-queue article details', (e) => e.innerText)
    for (const criterion of ['relevance', 'audience fit', 'novelty', 'timeliness', 'credibility', 'template fit', 'simplicity', 'affordability'])
        assert.match(why, new RegExp(criterion, 'i'))
    for (const w of [1440, 820, 390]) {
        await fit(w)
        await shot(w)
    }
    // Every control has a name and a 44px target on the narrow layout.
    const small = await page.$$eval('.topic-queue :is(button, input, select)', (e) =>
        e.filter((x) => x.offsetWidth && x.getBoundingClientRect().height < 43.5).map((x) => x.outerHTML.slice(0, 80)),
    )
    assert.deepEqual(small, [])
    // Rejecting every topic leaves a clearly labelled empty queue and a history.
    while (await page.$('.topic-queue [data-topic]')) {
        const before = (await titles()).length
        await press('Reject')
        await page.waitForFunction((n) => document.querySelectorAll('.topic-queue [data-topic]').length < n, {}, before)
    }
    assert.match(await panel(), /The queue is empty/)
    await shot('empty')
    await press('Show history')
    await page.waitForFunction(() => document.querySelectorAll('.topic-queue [data-topic]').length === 6)
    assert.match(await panel(), /Why chosen: Highest score \d+ of 1 eligible\./)
    assert.deepEqual(errors.filter((e) => !/409/.test(e)), [])
    console.log('Topic queue: keyboard reorder, focus, citations, review, duplicates, score explanations, 1440/820/390 and empty queue passed')
} finally {
    await browser?.close()
    server?.kill()
    rmSync(tmp, { recursive: true, force: true })
}
