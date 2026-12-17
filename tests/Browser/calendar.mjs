// Calendar (PLAN2-27). Run from the project root after npm run build. Use PUPPETEER_MODULE to
// supply an external Puppeteer module and CHROMIUM_PATH for system Chromium. All masters,
// covers and deliveries are simulated local fixtures.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs'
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
    OUTBOUND_PAUSED: 'false',
    SCHEDULED_GENERATION: 'true',
    BROWSER_PASSWORD: randomBytes(24).toString('hex'),
}
const php = (code) => {
    try {
        return String(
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
use App\Services\{Scheduling, Topics, Research, ReferenceAnalysis, ReferenceTemplates, PlanTemplates, PlanAssets, Studio};
use App\Services\Production\Episodes;
use App\Services\Templates\Mapper;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;
` + code,
            ],
            { env, stdio: ['ignore', 'pipe', 'pipe'] },
            ),
        )
    } catch (error) {
        // PHP reports fatal errors on stdout.
        throw new Error('PHP helper failed: ' + String(error.stdout).slice(0, 900))
    }
}

// Two schedules with history, a ready episode, a draft episode, held and pending slots.
const SEED = String.raw`
if (Artisan::call('migrate', ['--force'=>true]) !== 0) exit(3);
App\Services\OwnerProvisioner::create('Studio Owner','test@example.test',getenv('BROWSER_PASSWORD'));
$brand=DB::table('brands')->first();
$user=(int) DB::table('workspace_members')->value('user_id');
$source=Research::record($brand,$user,['title'=>'Ice in water','platform'=>'YouTube','purpose'=>'analysis','method'=>'notes','notes'=>'A question and an experiment','provenance'=>'Owner','observed_on'=>today()->toDateString(),'expires_on'=>today()->addMonth()->toDateString()]);
$analysis=ReferenceAnalysis::analyze($brand,$user,$source,['narrative'=>['premise'=>'Why frozen water floats','character'=>'teacher','action'=>'drops ice','location'=>'kitchen','payoff'=>'ice floats']]);
$v=ReferenceTemplates::create($brand,$user,$analysis,['hook'=>'Ask a surprising question','audience'=>'Curious adults','format'=>'AI Pet Comedy','platform'=>'YouTube','beats'=>['Question','Demonstrate','Answer'],'parameters'=>['duration_ms'=>[30000,60000],'shots'=>[3,6],'hook_ms'=>[200,1600]]]);
PlanTemplates::register($brand,$v['id'],['name'=>'Science explainer']);
$spec=Mapper::fromRevision(DB::table('reference_templates')->find($v['id']),['style'=>'flat_cartoon','language'=>'ms']);
$spec['parameters']['duration_ms']=[30000,60000];
$spec['beats']=['Perhatikan','Bandingkan','Ingat'];
$json=json_encode($spec);
DB::table('template_specs')->where('id',$v['id'])->update(['spec'=>$json,'digest'=>hash('sha256',$json)]);
DB::table('reference_templates')->where('id',$v['id'])->update(['status'=>'approved']);
DB::table('template_families')->where('id',$v['family_id'])->update(['approved_id'=>$v['id'],'stage'=>'ready','name'=>'Science explainer']);
$account=(string) Str::uuid();
DB::table('social_accounts')->insert(['id'=>$account,'workspace_id'=>$brand->workspace_id,'brand_id'=>$brand->id,'platform'=>'youtube','external_id'=>'UCfixture','title'=>'Sains MY','state'=>'connected','user_id'=>$user,'created_at'=>now(),'updated_at'=>now()]);
DB::table('account_connections')->insert(['id'=>(string) Str::uuid(),'workspace_id'=>$brand->workspace_id,'brand_id'=>$brand->id,'account_id'=>$account,'platform'=>'youtube','state'=>'active','channel_id'=>'UCfixture','channel_title'=>'Sains MY','scopes'=>json_encode([config('studio.publishing.youtube.scopes')[0]]),'key_version'=>1,'user_id'=>$user,'created_at'=>now(),'updated_at'=>now()]);
$profile=(string) Str::uuid();
DB::table('studio_connections')->insert(['id'=>$profile,'brand_id'=>$brand->id,'platform'=>'tiktok','label'=>'TikTok MY','created_at'=>now(),'updated_at'=>now()]);
$make=fn(string $name,string $mode,array $slots,array $targets)=>Scheduling::create($brand,$user,$v['id'],['name'=>$name,'timezone'=>'UTC','generate_at'=>'00:00','publish_slots'=>$slots,'weekdays'=>range(1,7),'daily_count'=>count($slots),'mode'=>$mode,'topic_policy'=>['manual_first'=>true,'kinds'=>['owner']],'targets'=>$targets]);
$science=$make('Malaysian Science','review',['12:00','20:00'],[['account_id'=>$account],['profile_id'=>$profile]]);
$drafts=$make('Draft ideas','draft',['13:00'],[['profile_id'=>$profile]]);
foreach (['Kenapa ais terapung','Bagaimana pelangi terbentuk','Mengapa langit biru','Dari mana datang hujan'] as $t) Topics::ingest($brand,null,[['title'=>$t,'language'=>'ms']],'owner');

// History: yesterday's slots, then missed by the scheduler.
Scheduling::materialize(DB::table('template_schedules')->find($science), now()->subDays(2)->startOfDay(), 1);
Scheduling::dispatch(now());

// Upcoming slots from tomorrow.
$tomorrow=now()->addDay()->startOfDay();
Scheduling::materialize(DB::table('template_schedules')->find($science), $tomorrow, 2);
Scheduling::materialize(DB::table('template_schedules')->find($drafts), $tomorrow, 1);
// Open tomorrow's generation window now so production can run before the test starts.
DB::table('schedule_occurrences')->where('state','pending')->where('local_date',$tomorrow->toDateString())->update(['due_at'=>now()->subMinute()]);
Scheduling::dispatch(now());
$reserved=DB::table('schedule_occurrences')->where('state','reserved')->orderBy('publish_at')->orderBy('id')->get();
$ready=$reserved->firstWhere('schedule_id',$science);
$draft=$reserved->firstWhere('schedule_id',$drafts);
Episodes::produce($brand,$draft->id);
$snapshot=$ready->snapshot;
DB::table('schedule_occurrences')->where('id',$ready->id)->update(['snapshot'=>json_encode(['mode'=>'draft']+json_decode($snapshot,true))]);
$episode=Episodes::produce($brand,$ready->id);
$dir=storage_path('app/private/fixture'); mkdir($dir);
(new Process(['ffmpeg','-loglevel','error','-f','lavfi','-i','color=c=teal:s=36x64:r=10:d=1','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',"$dir/m.mp4"]))->mustRun();
(new Process(['ffmpeg','-loglevel','error','-f','lavfi','-i','color=c=teal:s=36x64','-frames:v','1',"$dir/c.png"]))->mustRun();
DB::table('episodes')->where('id',$episode->id)->update(['state'=>'ready','master_id'=>PlanAssets::store($brand,$v['id'],"$dir/m.mp4"),'cover_id'=>PlanAssets::store($brand,$v['id'],"$dir/c.png"),'master_digest'=>hash_file('sha256',"$dir/m.mp4"),'qa'=>json_encode(['qa'=>true,'profile'=>'master','simulated'=>true])]);
DB::table('schedule_occurrences')->where('id',$ready->id)->update(['snapshot'=>$snapshot,'state'=>'ready']);
echo json_encode(['ready'=>$ready->id]);
`

let browser, server
try {
    for (const dir of ['framework/views', 'framework/cache', 'framework/sessions', 'app/private', 'logs'])
        mkdirSync(tmp + '/' + dir, { recursive: true })
    writeFileSync(env.DB_DATABASE, '', { mode: 0o600 })
    php(SEED)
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
        args: ['--lang=en-US', ...(process.env.CHROMIUM_NO_SANDBOX === '1' ? ['--no-sandbox'] : [])],
    })
    const page = await browser.newPage()
    page.setDefaultTimeout(15000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const visible = (sel) => page.waitForSelector(sel, { visible: true })
    const status = (text) =>
        page.waitForFunction(
            (t) => document.querySelector('.cal-status')?.innerText.includes(t),
            {},
            text,
        )
    // Find a control by its text inside a scope and press it with the keyboard.
    const press = async (scope, name, key = 'Enter') => {
        const target = await page.waitForFunction(
            (sel, text) =>
                [...document.querySelectorAll(sel)]
                    .flatMap((root) => [...root.querySelectorAll('button, summary, a')])
                    .find((b) => b.checkVisibility() && b.innerText.trim().startsWith(text)),
            {},
            scope,
            name,
        )
        await target.focus()
        await page.keyboard.press(key)
        return target
    }
    const focused = () =>
        page.evaluate(() => document.activeElement?.innerText || document.activeElement?.className)
    const releases = 'section[aria-labelledby="cal-releases"]'
    const schedules = 'section[aria-labelledby="cal-schedules"]'
    const articles = () =>
        page.$$eval(releases + ' article', (e) => e.map((x) => x.innerText))
    const article = (title) => `article[aria-label^="${title} at "]`
    const filter = async (label, value) => {
        await page.select(`select[aria-label="Filter by ${label}"]`, value)
    }
    const query = (code) => php(code).trim()
    const fit = async (width) => {
        await page.setViewport({ width, height: 900 })
        await page.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth)
    }
    const shot = async (name) => {
        if (process.env.SCREENSHOT_DIR)
            await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/calendar-${name}.png`, fullPage: true })
    }

    await page.setViewport({ width: 1440, height: 900 })
    await page.goto(base)
    await visible('[name=email]')
    await page.type('[name=email]', 'test@example.test')
    await page.type('[name=password]', env.BROWSER_PASSWORD)
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelector('h1')?.innerText === 'Overview')
    await page.goto(base + '/calendar')
    await visible(releases + ' article')

    // Real generation and review states for each release.
    let text = (await articles()).join('\n---\n')
    for (const state of ['Generation: Master ready', 'Generation: Draft ready for review', 'Generation: Queued for generation', 'Needs your review', 'Export package pending review', 'Draft only, no release', 'private master passed QA', 'script and storyboard only'])
        assert(text.includes(state), 'missing state ' + state)
    const upcoming = (await articles()).length

    // Keyboard-only schedule creation, pause, resume and preview.
    await press('.calendar-page', 'New schedule')
    await visible('.cal-form [name=name]')
    await page.focus('.cal-form [name=name]')
    await page.keyboard.type('Weekend facts')
    await page.focus('.cal-form [name=weekly]')
    await page.keyboard.type('3')
    await page.focus('.cal-form [name=account_id]')
    await page.keyboard.press('Space')
    await page.focus('.cal-form button.cal-primary')
    await page.keyboard.press('Enter')
    await status('Saved.')
    await page.waitForFunction((sel) => document.querySelector(sel).innerText.includes('Weekend facts'), {}, schedules)
    assert.match(await page.$eval(schedules, (e) => e.innerText), /at most 3 a week/)
    assert.match(await focused(), /Create schedule/, 'focus stays on the pressed control while saving')

    const science = `${schedules} .cal-item:has(button)`
    const first = await page.evaluateHandle(
        (sel) => [...document.querySelectorAll(sel)].find((e) => e.innerText.includes('Malaysian Science')),
        science,
    )
    const inSchedule = async (label) => {
        const button = await page.waitForFunction(
            (root, t) => [...root.querySelectorAll('button')].find((b) => b.innerText.trim() === t),
            {},
            first,
            label,
        )
        await button.focus()
        await page.keyboard.press('Enter')
    }
    await inSchedule('Preview week')
    await visible('ul[aria-label="Upcoming times for Malaysian Science"] li')
    const times = await page.$$eval('.cal-times li', (e) => e.map((x) => x.innerText))
    assert(times.length >= 12 && times.length <= 14, "a week of upcoming times only")
    // Only upcoming slots are listed, so the first is whichever of 12:00 or 20:00 UTC comes next.
    const now = new Date()
    const next = [12, 20, 36]
        .map((h) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), h)))
        .find((d) => d > now)
    const expected = `${next.toISOString().slice(0, 10)} ${String(next.getUTCHours()).padStart(2, '0')}:00 UTC`
    assert(times[0].includes(expected), `first upcoming time is ${expected}: ${times[0]}`)
    await inSchedule('Pause')
    await status('Schedule paused.')
    await page.waitForFunction((root) => root.innerText.includes('Paused: Paused by owner.'), {}, first)
    assert.equal(await focused(), 'Resume', 'focus stays on the toggled button')
    await shot('paused')
    await page.keyboard.press('Enter')
    await status('Schedule resumed.')

    // Failure notifications are saved per schedule; the activity feed shows the pause reason.
    const activity = 'section[aria-labelledby="cal-activity"]'
    await page.waitForFunction((sel) => document.querySelector(sel).innerText.includes('Paused by owner.'), {}, activity)
    let feed = await page.$eval(activity, (e) => e.innerText)
    assert.match(feed, /Release missed/)
    assert.match(feed, /Schedule paused/)
    const summary = await page.waitForFunction(
        (root) => [...root.querySelectorAll('summary')].find((s) => s.innerText.startsWith('Notifications:')),
        {},
        first,
    )
    assert.match(await summary.evaluate((e) => e.innerText), /Notifications: studio activity$/)
    await summary.focus()
    await page.keyboard.press('Enter')
    const email = await first.evaluateHandle((root) => root.querySelector('input[name=notify_email]'))
    await email.focus()
    await page.keyboard.type('not-an-address')
    await page.keyboard.press('Enter')
    assert.equal(await email.evaluate((e) => e.validity.valid), false)
    await email.evaluate((e) => (e.value = ''))
    await page.keyboard.type('alerts@example.test')
    await page.keyboard.press('Enter')
    await status('Notification settings saved.')
    await page.waitForFunction((root) => root.innerText.includes('email alerts@example.test (sending off)'), {}, first)
    // "Show release" moves focus to the slot the entry is about.
    await press(activity, 'Show release')
    await page.waitForFunction(() => document.activeElement?.id.startsWith('slot-'))
    await filter('time', 'upcoming')

    // Drag-free rescheduling by typing a wall time, then skip and cancel.
    const pendingTitle = 'Malaysian Science'
    const openChange = async (nth) => {
        const handle = await page.waitForFunction(
            (sel, t, n) =>
                [...document.querySelectorAll(sel + ' article')].filter(
                    (a) => a.getAttribute('aria-label').startsWith(t + ' at ') && a.querySelector('summary').innerText.startsWith('Change'),
                )[n],
            {},
            releases,
            pendingTitle,
            nth,
        )
        const open = await handle.evaluate((a) => a.querySelector('details').open)
        if (!open) {
            await (await handle.$('summary')).focus()
            await page.keyboard.press('Enter')
        }
        return handle
    }
    // Pending slots carry the schedule name; reserved ones carry their topic.
    let slot = await openChange(0)
    const before = await slot.evaluate((a) => a.getAttribute('aria-label'))
    const target = new Date(Date.now() + 5 * 86400000)
    const pad = (n) => String(n).padStart(2, '0')
    const input = await slot.$('input[type=datetime-local]')
    await input.focus()
    await page.keyboard.type(pad(target.getUTCMonth() + 1) + pad(target.getUTCDate()) + target.getUTCFullYear())
    await page.keyboard.press('Tab')
    await page.keyboard.type('0315p')
    const day = `${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-${pad(target.getUTCDate())}`
    assert.equal(await input.evaluate((e) => e.value), day + 'T15:15')
    await (await slot.$('button[type=submit]')).focus()
    await page.keyboard.press('Enter')
    await status('Release moved.')
    await page.waitForFunction((sel, d) => document.querySelector(sel).innerText.includes(d + ' 15:15 UTC'), {}, releases, day)
    assert(before)

    slot = await openChange(0)
    await press(`article[aria-label="${await slot.evaluate((a) => a.getAttribute('aria-label'))}"]`, 'Skip')
    await status('Release skipped.')
    await page.waitForFunction(() => document.activeElement !== document.body)
    slot = await openChange(0)
    await press(`article[aria-label="${await slot.evaluate((a) => a.getAttribute('aria-label'))}"]`, 'Cancel release')
    await status('Release cancelled.')

    // Status, schedule and time filters.
    await filter('status', 'skipped')
    let shown = await articles()
    assert.equal(shown.length, 1)
    assert.match(shown[0], /Generation: Skipped/)
    await filter('status', 'cancelled')
    shown = await articles()
    assert(shown.length >= 1 && shown.every((a) => /Cancelled/.test(a)))
    await filter('status', 'rescheduled')
    assert.equal((await articles()).length, 1)
    await filter('status', 'awaiting_review')
    assert((await articles()).every((a) => a.includes('Needs your review')))
    await filter('status', '')
    const ids = await page.$$eval('select[aria-label="Filter by schedule"] option', (o) => Object.fromEntries(o.map((x) => [x.innerText, x.value])))
    await filter('schedule', ids['Draft ideas'])
    shown = await articles()
    assert.equal(shown.length, 1)
    assert.match(shown[0], /Draft ready for review/)
    await filter('schedule', ids['Weekend facts'])
    assert.match(await page.$eval(releases, (e) => e.innerText), /No releases match these filters\./)
    await filter('schedule', '')

    // History keeps each slot's own snapshot even after the schedule changed.
    await filter('time', 'past')
    shown = await articles()
    assert.equal(shown.length, 2)
    assert(shown.every((a) => a.includes('not backfilled')), 'missed releases explain themselves')
    await press(releases, 'Snapshot')
    const version = Number(query(`echo DB::table('template_schedules')->where('name','Malaysian Science')->value('version');`))
    assert.equal(version, 4, 'pause, resume and the notification change moved the schedule to version 4')
    const snapshot = await page.$eval(releases + ' details[open] .cal-snapshot', (e) => e.innerText)
    assert.match(snapshot, /Malaysian Science · version 1/)
    assert.match(snapshot, /Review before publishing/)
    assert.match(snapshot, /Local script writer/)
    assert.equal(await page.$(releases + ' details[open] form'), null, 'history cannot be edited')
    await shot('history')
    await filter('time', 'upcoming')

    // Approve each destination from the calendar; publication states update.
    const readyId = JSON.parse(query(`echo json_encode(DB::table('schedule_occurrences')->where('state','ready')->value('topic_id'));`))
    const readyTitle = JSON.parse(query(`echo json_encode(DB::table('topic_candidates')->where('id','${readyId}')->value('title'));`))
    const ready = article(readyTitle)
    await press(ready, 'Approve YouTube')
    await status('Release approved for YouTube.')
    await page.waitForFunction((s) => document.querySelector(s).innerText.includes('Approved'), {}, ready)
    await page.waitForFunction((s) => document.querySelector(s).innerText.includes('Sends at the publish time.'), {}, ready)
    await press(ready, 'Approve TikTok')
    await status('Release approved for TikTok.')
    const link = await visible(ready + ' a.cal-link')
    const download = await page.evaluate(async (href) => {
        const r = await fetch(href)
        return [r.status, r.headers.get('content-disposition')]
    }, await link.evaluate((a) => a.href))
    assert.equal(download[0], 200)
    assert.match(download[1], /attachment/)
    // The delivery the fixture adapter records appears as its own publication state.
    query(`$b=DB::table('brands')->first(); $d=DB::table('occurrence_deliveries')->where('channel','api')->where('state','approved')->value('id'); App\\Services\\Publishing\\EpisodeDelivery::simulate($b,$d);`)
    await page.reload()
    await visible(ready)
    text = await page.$eval(ready, (e) => e.innerText)
    assert.match(text, /Sent privately \(simulated\)/)
    assert.match(text, /Package downloaded/)

    // A missed release: approve late, then send it deliberately.
    query(`$d=DB::table('occurrence_deliveries')->where('channel','api')->where('state','simulated')->first();
    DB::table('occurrence_deliveries')->where('id',$d->id)->update(['state'=>'missed','receipt'=>null,'simulated'=>false,'approval_digest'=>null,'approved_at'=>null,'reason'=>'The release window passed before delivery. Missed releases are not backfilled; review it to release it yourself.']);
    DB::table('schedule_occurrences')->where('id',$d->occurrence_id)->update(['publish_at'=>now()->subHour()]);`)
    await page.reload()
    await visible(releases)
    await filter('time', 'past')
    await visible(ready)
    await press(ready, 'Approve YouTube')
    await status('Release approved for YouTube.')
    await page.waitForFunction((s) => document.querySelector(s).innerText.includes('Send now'), {}, ready)
    await press(ready, 'Send now')
    await status('Sent privately (simulated).')
    await page.waitForFunction((s) => document.querySelector(s).innerText.includes('Sent privately (simulated)'), {}, ready)
    await filter('time', 'all')

    for (const w of [1440, 820, 390]) {
        await fit(w)
        await shot(String(w))
    }
    // Narrow layout: every visible control has a name and a 44px target, with the
    // creation form, a snapshot and its change form open.
    await page.$$eval('.calendar-page .cal-wrap details', (all) => {
        all[0].open = true
        all.find((d) => d.querySelector('form[aria-label="Change this release"]')).open = true
    })
    await visible('form[aria-label="Change this release"] input')
    const bad = await page.$$eval('.calendar-page .cal-wrap :is(button, select, summary, a, input:not([type=checkbox]), label:has(input[type=checkbox]))', (e) =>
        e
            .filter((x) => x.checkVisibility())
            .filter((x) => x.getBoundingClientRect().height < 43.5 || !(x.innerText?.trim() || x.labels?.length || x.getAttribute('aria-label')))
            .map((x) => x.outerHTML.slice(0, 90)),
    )
    assert.deepEqual(bad, [])
    await fit(390)
    await shot('390-open')
    // Tab moves through the page with a visible focus ring.
    await page.focus('select[aria-label="Filter by time"]')
    await page.keyboard.press('Tab')
    const ring = await page.evaluate(() => [document.activeElement.getAttribute('aria-label'), getComputedStyle(document.activeElement).outlineStyle])
    assert.equal(ring[0], 'Filter by schedule')
    assert.notEqual(ring[1], 'none')
    assert.equal(upcoming > 0, true)
    assert.deepEqual(errors, [])
    console.log('Calendar: generation/review/publication states, keyboard create/preview/pause/resume/reschedule/skip/cancel, filters, snapshot history, approval, 1440/820/390 passed')
} finally {
    await browser?.close()
    server?.kill()
    rmSync(tmp, { recursive: true, force: true })
}
