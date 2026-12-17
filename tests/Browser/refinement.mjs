// Run from the project root after npm run build. Use PUPPETEER_MODULE to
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
$brand=(array) DB::table('brands')->first();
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
    const click = async (sel) => {
        await visible(sel)
        await page.click(sel)
    }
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

    if(!env.PREVIEW_FIXTURE){
        env.PREVIEW_FIXTURE=tmp+'/test.mp4'
        execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=540x960:rate=30','-t','4','-pix_fmt','yuv420p','-threads','1',env.PREVIEW_FIXTURE])
    }
    const revision=String(php(String.raw`use App\Services\Scheduling;
use App\Services\Topics;
use App\Services\OwnerProvisioner;
use App\Services\PlanTemplates;
use App\Services\ReferenceAnalysis;
use App\Services\ReferenceTemplates;
use App\Services\Research;
use App\Services\Templates\Families;
use App\Services\Templates\Library;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\Process\Process;
$brand=DB::table('brands')->first(); $user=DB::table('workspace_members')->value('user_id');
    $source = Research::record($brand, $user, ['title' => 'Reference clip drill', 'platform' => 'YouTube', 'purpose' => 'analysis', 'method' => 'notes', 'notes' => 'Owner notes',
        'provenance' => 'Owner', 'observed_on' => today()->toDateString(), 'expires_on' => today()->addMonth()->toDateString()]);
    $analysis = ReferenceAnalysis::analyze($brand, $user, $source, ['narrative' => ['premise' => 'A teacher explains density', 'character' => 'teacher',
        'action' => 'drops ice into a jar', 'location' => 'kitchen', 'payoff' => 'the ice floats']]);
    $input = ['hook' => 'Open on frost patterns', 'audience' => 'Curious adults', 'format' => 'AI Pet Comedy', 'platform' => 'YouTube',
        'beats' => ['Question', 'Demonstrate', 'Answer'], 'parameters' => ['duration_ms' => [30000, 45000], 'shots' => [3, 6], 'hook_ms' => [200, 1600]]];
    $v1 = ReferenceTemplates::create($brand, $user, $analysis, $input);
    PlanTemplates::register($brand, $v1['id'], ['name' => 'Why ice floats']);

$id=$v1['id'];
$job=(string)Str::uuid();
$asset=App\Services\PlanAssets::store($brand,$id,getenv('PREVIEW_FIXTURE'));
DB::table('plan_render_attempts')->insert(['id'=>$job,'revision_id'=>$id,'workspace_id'=>$brand->workspace_id,'brand_id'=>$brand->id,'scope'=>'full','state'=>'succeeded','manifest'=>json_encode(['topic'=>'Density']), 'request_key'=>hash('sha256',$job),'fence'=>(string)Str::uuid(),'asset_id'=>$asset,'report'=>json_encode(['qa'=>true]),'created_at'=>now(),'updated_at'=>now()]);
echo $id;`)).trim()
    await page.goto(base+'/templates/'+revision+'/refine')
    await visible('.ref-preview video')
    await page.waitForFunction(()=>document.querySelector('video')?.readyState>0)
    await page.$eval('video',v=>{v.currentTime=1.25})
    const shot=async name=>{
        if(process.env.SCREENSHOT_DIR)await page.screenshot({path:process.env.SCREENSHOT_DIR+'/refine-'+name+'.png',fullPage:true})
    }
    for(const w of [1440,820,390]){
        await fit(w)
        await shot(w)
    }
    await button('Chat')
    await page.type('.ref-chat textarea','Rename scene 2 to "Show the cause"')
    await button('Review changes')
    await visible('.ref-diff')
    assert.match(await page.$eval('.ref-diff',e=>e.innerText),/Scene 2 · changed/)
    await shot('diff')
    await button('Settings')
    await button('Scenes')
    await button('Preview')
    assert.ok(Math.abs(await page.$eval('video',v=>v.currentTime)-1.25)<.1)
    await button('Chat')
    await button('Accept')
    await page.waitForFunction(()=>document.querySelector('.ref-heading')?.innerText.includes('v2'))
    await button('Scenes')
    assert.match(await page.$eval('.ref-scenes',el=>el.innerText),/Show the cause/)
    // A sample of the accepted revision (full report, so approval and cover frames can read it)
    // plus a queued test to cancel.
    const v2=page.url().match(/templates\/([0-9a-f-]+)\/refine/)[1]
    env.V2=v2
    const stills=tmp+'/cover.png'
    execFileSync('ffmpeg',['-v','error','-i',env.PREVIEW_FIXTURE,'-frames:v','1','-threads','1',stills])
    execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=0x2f80ed:size=600x1000','-frames:v','1','-threads','1',tmp+'/own.png'])
    env.STILL=stills
    const queued=String(php(String.raw`use App\Services\PlanAssets;
use App\Services\PlanTemplates;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
$brand=DB::table('brands')->first(); $id=getenv('V2');
$video=getenv('PREVIEW_FIXTURE'); $cover=getenv('STILL'); $digest=PlanTemplates::read($brand,$id)['digest'];
$row=fn($job,$extra)=>DB::table('plan_render_attempts')->insert(array_merge(['id'=>$job,'revision_id'=>$id,'workspace_id'=>$brand->workspace_id,'brand_id'=>$brand->id,'scope'=>'full',
 'manifest'=>json_encode(['topic'=>'Density','digest'=>$digest,'scenes'=>[[],[],[]]]),'request_key'=>hash('sha256',$job),'fence'=>(string)Str::uuid(),'created_at'=>now(),'updated_at'=>now()],$extra));
$done=(string)Str::uuid(); $fence=(string)Str::uuid();
$row($done,['state'=>'succeeded','fence'=>$fence,'asset_id'=>PlanAssets::store($brand,$id,$video),'cover_id'=>PlanAssets::store($brand,$id,$cover),
 'report'=>json_encode(['qa'=>true,'width'=>540,'height'=>960,'frames'=>120,'digest'=>$digest,'fence'=>$fence,'video'=>hash_file('sha256',$video),'cover'=>hash_file('sha256',$cover)])]);
$queued=(string)Str::uuid(); $row($queued,['state'=>'queued','created_at'=>now()->subMinute()]); echo $queued;`)).trim()
    await page.reload()
    await visible('.ref-preview video')

    // Phone: direct edit in Settings yields a diff that can be discarded; tabs work from the keyboard.
    await fit(390)
    const tab=async name=>{
        const handle=await page.waitForFunction(n=>[...document.querySelectorAll('.ref-tabs button')].find(b=>b.innerText.trim()===n),{},name)
        await handle.focus()
        await page.keyboard.press('Enter')
        assert.equal(await handle.evaluate(b=>b.getAttribute('aria-pressed')),'true')
    }
    await tab('Settings')
    await page.$$eval('.ref-settings summary',nodes=>nodes.find(n=>n.innerText==='Motion').click())
    await page.select('[name="motion.transition"]','fade')
    const fade=await page.$eval('[name="motion.transition"]',el=>el.value)
    assert.equal(fade,'fade')
    await button('Review edits')
    await visible('.ref-diff')
    assert.match(await page.$eval('.ref-diff',e=>e.innerText),/Direct edits[\s\S]*motion\.transition[\s\S]*Restyle all scenes/)
    await shot('direct-390')
    await button('Discard')
    await page.waitForFunction(()=>!document.querySelector('.ref-diff'))

    // Cancel a queued test, then compare the two versions.
    await tab('Preview')
    await button('Cancel full test · queued')
    await page.waitForFunction(()=>![...document.querySelectorAll('button')].some(b=>b.innerText.startsWith('Cancel full')))
    assert.match(String(php(String.raw`echo DB::table('plan_render_attempts')->where('state','cancelled')->count();`)),/^1$/)
    const compareSelect=async()=>page.evaluateHandle(()=>[...document.querySelectorAll('.ref-preview label')].find(l=>l.innerText.startsWith('Compare with')).querySelector('select'))
    const select=await compareSelect()
    const older=await select.evaluate(el=>[...el.options].find(o=>o.text.includes('v1')).value)
    await select.select(older)
    await page.waitForFunction(()=>document.querySelectorAll('.ref-compare video').length===2)
    assert.match(await page.$eval('.ref-compare',e=>e.innerText),/v2[\s\S]*v1/)
    assert.match(await page.$eval('.ref-preview',e=>e.innerText),/Cost MYR 0\.00 charged/)
    await fit(390)
    await shot('compare-390')

    // Feedback on the finished test.
    await page.$$eval('.ref-preview summary',n=>n[0].click())
    await page.type('.ref-preview [name=note]','Opening is too slow')
    await button('Save feedback')
    await page.waitForFunction(()=>document.querySelector('.ref-preview').innerText.includes('Opening is too slow'))

    // Approval: originality confirmation, then the owner checkbox.
    await fit(1440)
    await page.$$eval('.ref-settings summary',nodes=>nodes.find(n=>n.innerText==='Production approval').click())
    await page.type('[name=differences]','Original motion, wording and illustrations')
    await button('Confirm original work')
    await visible('.ref-settings input[type=checkbox]')
    await page.click('.ref-settings input[type=checkbox]')
    await button('Approve revision')
    await page.waitForFunction(()=>document.querySelector('.ref-heading').innerText.includes('Approved'))
    await page.$$eval('.ref-settings summary',nodes=>nodes.find(n=>n.innerText==='Cover image').click())
    const cover=()=>page.$eval('img[alt="Selected cover"]',i=>i.getAttribute('src'))
    // The sync queue already ran the automatic cover after approval.
    await visible('img[alt="Selected cover"]')
    const automatic=await cover()
    const changed=async prior=>page.waitForFunction(p=>document.querySelector('img[alt="Selected cover"]').getAttribute('src')!==p,{},prior)
    await page.type('[name=time]','2.5')
    await button('Use frame')
    await changed(automatic)
    const manual=await cover()
    await button('Use automatic frame')
    await changed(manual)
    await button('Quote a custom image')
    await button('Cancel image request')
    await button('Quote a custom image')
    await button('Confirm and get prompt')
    await visible('[name=image]')
    await shot('cover-1440')
    const before=await cover()
    await (await page.$('[name=image]')).uploadFile(tmp+'/own.png')
    await page.click('[name=rights]')
    await button('Import cover')
    await changed(before)
    await fit(820)
    await shot('approved-820')
    await fit(390)
    await tab('Settings')
    await shot('approved-390')

    await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}])
    const moving=await page.$$eval('.ref-editor, .ref-editor *',els=>els.filter(e=>{const c=getComputedStyle(e);return parseFloat(c.transitionDuration)>0.001||c.animationName!=='none'}).length)
    assert.equal(moving,0)
    assert.deepEqual(errors,[])
    console.log('Refinement editor: desktop, tablet, mobile, keyboard tabs, playback, chat and direct diffs, acceptance, cancel, comparison, feedback, approval, cover picker and reduced motion passed')
}finally{
    await browser?.close()
    server?.kill()
    rmSync(tmp,{recursive:true,force:true})
}
