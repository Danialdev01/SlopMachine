// Run from the project root after npm run build. Use PUPPETEER_MODULE to
// supply an external Puppeteer module and CHROMIUM_PATH for system Chromium.
// Queue jobs use the same local FFmpeg fixture as FilmTest. Set FILM3D_FULL=1
// for production resolution with the installed kit (can take hours).
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import {
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
    existsSync,
    readFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { once } from "node:events";

const { default: puppeteer } = await import(
    process.env.PUPPETEER_MODULE || "puppeteer"
);
assert(!existsSync("public/hot"), "Stop the Vite dev server first");
assert(existsSync("public/build/manifest.json"), "Run npm run build");
const tmp = mkdtempSync(resolve("storage/app/private/check-"));
const env = {
    ...process.env,
    APP_ENV: "testing",
    STUDIO_NODE_BINARY: process.execPath,
    APP_DEBUG: "false",
    APP_CONFIG_CACHE: tmp + "/config.php",
    APP_KEY: "base64:" + randomBytes(32).toString("base64"),
    DB_CONNECTION: "sqlite",
    DB_URL: "",
    DB_DATABASE: tmp + "/test.sqlite",
    SESSION_DRIVER: "database",
    CACHE_STORE: "database",
    QUEUE_CONNECTION: "database",
    LARAVEL_STORAGE_PATH: tmp + "/storage",
    EXPLAINER_ROOT: process.env.EXPLAINER_ROOT || resolve("storage/app/explainer-video"),
    YOUTUBE_DRIVER: "fake",
    YOUTUBE_API_PUBLISHING: "true",
    YOUTUBE_PUBLIC_RELEASE: "false",
    OUTBOUND_PAUSED: "false",
    CLAUDE_BINARY: tmp + "/claude",
    ...(process.env.FILM3D_FULL
        ? {}
        : { FILM_WORKER: resolve("tests/Fixtures/film-worker.py") }),
    BROWSER_PASSWORD: randomBytes(24).toString("hex"),
};
const php = (code) =>
    execFileSync(
        "php",
        [
            "-r",
            String.raw`
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
if (DB::connection()->getDatabaseName() !== getenv('DB_DATABASE') || DB::connection()->getDriverName() !== 'sqlite') exit(2);
` + code,
        ],
        { env },
    );
let browser, server;
try {
    mkdirSync(tmp + "/storage/framework/views", { recursive: true });
    writeFileSync(env.DB_DATABASE, "", { mode: 0o600 });
    // A stand-in Claude that answers each kind of request in its own format.
    writeFileSync(
        env.CLAUDE_BINARY,
        "#!/usr/bin/env php\n<?php\n" +
            String.raw`
$asked = stream_get_contents(STDIN);
$reply = match (true) {
    str_contains($asked, 'Improve the idea') => ['title'=>'Bread that bakes itself','description'=>'Why a loaf keeps cooking after the oven.','style'=>'stick-qa-history'],
    str_contains($asked, 'Change only the pictures') => ['shots'=>[['shot'=>1,'camera'=>['move'=>'orbit']]]],
    str_contains($asked, 'Direct the speakers') => ['shots'=>[['shot'=>1,'direction'=>'hushed and curious']]],
    str_contains($asked, 'Write the post text') => ['title'=>'Fresh title','titles'=>['A','B','C'],'caption'=>'Fresh caption?','hashtags'=>['bread']],
    default => ['title'=>str_contains($asked, 'Make one change') ? 'Changed by AI' : 'Scripted by AI'] + json_decode(file_get_contents(__DIR__.'/plan.json'), true),
};
echo json_encode(['type'=>'result','subtype'=>'success','is_error'=>false,'result'=>json_encode($reply)]);
`,
        { mode: 0o700 },
    );
    writeFileSync(
        tmp + "/plan.json",
        readFileSync("workers/film3d/tests/fixtures/short.en.json", "utf8"),
    );
    php(String.raw`
if (Artisan::call('migrate', ['--force'=>true]) !== 0) exit(3);
App\Services\OwnerProvisioner::create('Studio Owner','test@example.test',getenv('BROWSER_PASSWORD'));
$brand=(array) DB::table('brands')->first();
DB::table('brands')->insert([...$brand,'id'=>(string) Illuminate\Support\Str::uuid(),'name'=>'Global']);
`);
    server = spawn(
        "php",
        [
            "-d",
            "variables_order=EGPCS",
            "-S",
            "127.0.0.1:0",
            resolve(
                "vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php",
            ),
        ],
        {
            cwd: resolve("public"),
            env,
            stdio: ["ignore", "ignore", "pipe"],
        },
    );
    const [start] = await once(server.stderr, "data");
    const base = String(start).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    assert(base, String(start));
    browser = await puppeteer.launch({
        executablePath: process.env.CHROMIUM_PATH,
        userDataDir: tmp + "/profile",
        args: process.env.CHROMIUM_NO_SANDBOX === "1" ? ["--no-sandbox"] : [],
    });
    server.stderr.resume();
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
        if (r.status() >= 400) errors.push(r.status() + " " + r.url());
    });
    const visible = (sel) => page.waitForSelector(sel, { visible: true });
    const click = async (sel) => {
        await visible(sel);
        await page.click(sel);
    };
    const has = (text) =>
        page.waitForFunction(
            (text) => document.body.innerText.includes(text),
            {},
            text,
        );
    const button = async (text) => {
        const el = await page.waitForFunction(
            (text) =>
                [...document.querySelectorAll("button")].find(
                    (b) =>
                        b.offsetWidth &&
                        !b.disabled &&
                        b.innerText.trim() === text,
                ),
            {},
            text,
        );
        await el.asElement().click();
    };
    const fit = async (width) => {
        await page.setViewport({ width, height: 900 });
        await page.evaluate(() => document.fonts.ready);
        assert(
            await page.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth,
            ),
            "Overflow at " + width,
        );
    };
    // Nobody runs a queue here: asking for work has to start it.
    let last = "";
    const finish = async () => {
        for (let i = 0; i < (process.env.FILM3D_FULL ? 1e5 : 100); i++) {
            const job = JSON.parse(
                php(
                    "echo json_encode(DB::table('film_jobs')->orderByDesc('id')->first(['id','state','error']));",
                ).toString(),
            );
            if (job && job.id !== last && !/queued|running/.test(job.state)) {
                assert.equal(job.state, "succeeded", job.error);
                last = job.id;
                await page.waitForFunction(
                    () => !document.querySelector(".create-progress"),
                );
                return;
            }
            await new Promise((done) => setTimeout(done, 200));
        }
        assert.fail(
            "The work never started or never ended: " +
                (await page.evaluate(() =>
                    [...document.querySelectorAll('[role=alert],[role=status],.create-error')].map((e) => e.innerText).join(" | "),
                )) +
                " ",
                php(
                    "echo json_encode(DB::table('film_jobs')->orderByDesc('id')->first(['id','kind','state','error','progress']));",
                ),
        );
    };
    const shot = async (name) => {
        if (!process.env.SHOT_DIR) return;
        await page.waitForSelector('[role="status"]:not(:empty)', { hidden: true });
        for (const width of [1440, 768, 390]) {
            await fit(width);
            await page.screenshot({
                path: `${process.env.SHOT_DIR}/ai-${name}-${width}.png`,
                fullPage: true,
            });
        }
        await fit(1440);
    };
    const wish = async (task, text, go) => {
        await visible(`[name=ask_${task}]`);
        await page.type(`[name=ask_${task}]`, text);
        await button(go);
        await finish();
        await has("The AI’s change is in.");
    };
    await fit(1440);
    await page.goto(base);
    await page.type("[name=email]", "test@example.test");
    await page.type("[name=password]", env.BROWSER_PASSWORD);
    await page.keyboard.press("Enter");
    await click("header .new-video");
    await visible(".create");
    await fit(390);
    await page.type("[name=title]", "The bakery");
    await page.type("[name=description]", "Explain how residual heat works.");
    await button("Get the prompt");
    await visible("[name=reply]");
    // Leaving in the second step keeps the work as a draft that resumes there.
    const resume = async (status) => {
        await page.goto(base + "/videos?status=draft");
        await has(status);
        await fit(390);
        if (process.env.SHOT_DIR)
            for (const width of [1440, 768, 390]) {
                await fit(width);
                await page.screenshot({
                    path: `${process.env.SHOT_DIR}/${status[0]}-${width}.png`,
                });
            }
        await click(".cards a.video");
    };
    await resume("Research and draft");
    await visible("[name=reply]");
    await click(".create-steps li:first-child button");
    await visible("[name=title]");
    assert.deepEqual(
        await page.$$eval("[name=title], [name=description]", (all) =>
            all.map((e) => e.value),
        ),
        ["The bakery", "Explain how residual heat works."],
    );
    await click(".create-steps li:nth-child(2) button");
    await visible("[name=reply]");
    // Connect an AI, then use it in every step.
    const ai = php(String.raw`
$id=(string) Illuminate\Support\Str::uuid();
DB::table('studio_connections')->insert(['id'=>$id,'brand_id'=>DB::table('films')->value('brand_id'),'platform'=>'claude-code','label'=>'Owner','secret'=>Crypt::encryptString('sk-ant-oat01-example-token-example'),'created_at'=>now(),'updated_at'=>now()]);
echo $id;`).toString();
    await page.reload();
    await visible("[name=reply]");
    await shot("draft-empty");
    await page.select("[name=ai_provider]", ai);
    await page.select("[name=ai_model]", "claude-haiku-5-5");
    await has("No draft yet");
    await click(".create-steps li:first-child button");
    assert.equal(
        await page.$eval("[name=model]", (e) => e.value),
        "claude-haiku-5-5",
    );
    // Video style: browse, search and choose one, then go back to Auto so the AI picks.
    await click('.create-skill:has([value="explainer"])');
    await button("Browse styles");
    await visible("dialog.create-style-dialog[open]");
    await page.type("dialog [type=search]", "chalkboard");
    await page.waitForFunction(
        () => document.querySelectorAll(".create-style-grid li").length === 1,
    );
    await shot("styles");
    await click(".create-style-grid li button");
    await page.waitForFunction(() => !document.querySelector("dialog[open]"));
    await has("Hand-Drawn Chalkboard History");
    await button("Use Auto");
    await has("The AI picks a style when you press Improve with AI");
    await button("Improve with AI");
    await finish();
    await page.waitForFunction(
        () =>
            document.querySelector("[name=title]")?.value ===
            "Bread that bakes itself",
    );
    await has("Stick-Figure History Q&A");
    await has("Picked by AI");
    await shot("idea");
    await button("Put mine back");
    assert.equal(
        await page.$eval("[name=title]", (e) => e.value),
        "The bakery",
    );
    await has("The AI picks a style when you press Improve with AI");
    await click('.create-skill:has([value="animated_3d"])');
    await button("Research and write the draft");
    await finish();
    await has("Choose the opening");
    await wish("script", "Make it funnier", "Change the draft");
    await shot("draft");
    php("DB::table('films')->update(['plan'=>null,'version'=>0,'writer'=>'manual','model'=>null]);DB::table('film_jobs')->delete();");
    await page.goto(base + "/videos?status=draft");
    await click(".cards a.video");
    await visible("[name=reply]");
    await page.type("[name=reply]", "{}");
    await button("Use this draft");
    await visible(".create-paste [role=alert]");
    await page.$eval(
        "[name=reply]",
        (e, v) => {
            Object.getOwnPropertyDescriptor(
                HTMLTextAreaElement.prototype,
                "value",
            ).set.call(e, v);
            e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        readFileSync("workers/film3d/tests/fixtures/short.en.json", "utf8"),
    );
    await button("Use this draft");
    await has("Choose the opening");
    await fit(1440);
    await page.type("[name=line-2]", " Look closer.");
    php("DB::table('films')->increment('version');");
    await button("Save");
    await has("another window");
    await button("Keep mine");
    await page.waitForFunction(
        () => !document.body.innerText.includes("unsaved changes"),
    );
    assert(
        php("echo DB::table('films')->value('plan');")
            .toString()
            .includes("Look closer."),
    );
    await button("Next: Cast and sets");
    await has("Draw the designs");
    await button("Draw the designs");
    await finish();
    await page.waitForFunction(
        () => document.querySelector(".create-cast img")?.naturalWidth > 0,
    );
    await fit(390);
    await fit(1440);
    await shot("cast");
    await button("Next: Voices");
    await has("Choose ElevenLabs");
    await shot("voices");
    await button("Draw the preview");
    await finish();
    await visible(".create-frame");
    await page.waitForFunction(
        () => document.querySelector(".create-frame img")?.naturalWidth > 0,
    );
    await resume("Preview");
    await visible(".create-frame");
    await fit(390);
    await fit(1440);
    await wish("look", "More movement", "Change the pictures");
    await has("Out of date");
    await shot("preview");
    await button("Undo");
    await page.waitForFunction(
        () => !document.body.innerText.includes("Out of date"),
    );
    await button("Edit the draft");
    await visible("[name=line-2]");
    await page.type("[name=line-2]", " Again.");
    await click(".create-steps li:nth-child(3) button");
    await has("Out of date");
    await click('[aria-label="Redraw shot 2"]');
    await finish();
    const redraw = JSON.parse(
        php("echo DB::table('film_jobs')->orderByDesc('id')->first()->input;"),
    );
    assert.deepEqual(redraw.shots, [1]);
    await page.waitForFunction(
        () => !document.body.innerText.includes("Out of date"),
    );
    await button("Approve and make the video");
    await visible(".create-progress");
    await finish();
    await visible(".create-download a");
    await wish("post", "Keep it short", "Write the post text");
    await has("Fresh caption?");
    assert(
        !(await page.evaluate(() =>
            document.body.innerText.includes("changed after this video"),
        )),
    );
    await shot("publish");
    await click(".create-steps li:nth-child(4) button");
    await has("The video is ready");
    for (const width of [390, 820, 1440]) await fit(width);
    await shot("generate");
    await button("Change voices");
    await wish("voice", "Start hushed", "Direct the voice");
    await has("Choose ElevenLabs");
    await button("Undo");
    await click(".create-steps li:nth-child(4) button");
    await has("Change voices");
    await click(".create-steps li:nth-child(5) button");
    await visible(".create-download a");
    await fit(320);
    await fit(1440);
    assert(
        await page.$eval(".create-download a", async (a) => {
            const r = await fetch(a.href);
            return (
                r.ok &&
                r.headers.get("content-type").includes("video/mp4") &&
                (await r.blob()).size > 0
            );
        }),
    );
    assert.deepEqual(errors, []);
    console.log(
        "Idea, import, conflict, preview, redraw, generate and download passed",
    );
} finally {
    await browser?.close();
    server?.kill();
    rmSync(tmp, { recursive: true, force: true });
}
