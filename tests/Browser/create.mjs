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
    YOUTUBE_DRIVER: "fake",
    YOUTUBE_API_PUBLISHING: "true",
    YOUTUBE_PUBLIC_RELEASE: "false",
    OUTBOUND_PAUSED: "false",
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
    const finish = async () => {
        await has("Waiting to start");
        php(String.raw`
if (!getenv('FILM3D_FULL')) config(['films.worker'=>base_path('tests/Fixtures/film-worker.py')]);
Artisan::call('queue:work', ['--once'=>true]);
if(DB::table('film_jobs')->orderByDesc('id')->first()->state !== 'succeeded') throw new Exception('Film job failed');
`);
        await page.waitForFunction(
            () => !document.querySelector(".create-progress"),
        );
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
    await button("Draw the preview");
    await finish();
    await visible(".create-frame");
    await page.waitForFunction(
        () => document.querySelector(".create-frame img")?.naturalWidth > 0,
    );
    await fit(390);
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
