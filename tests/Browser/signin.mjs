// Run from the project root after npm run build. Use PUPPETEER_MODULE to
// supply an external Puppeteer module and CHROMIUM_PATH for system Chromium.
// Signs in to Claude Code and Codex profiles with stand-in CLIs. No live login.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import {
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
    existsSync,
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
    CLAUDE_BINARY: tmp + "/claude",
    CODEX_BINARY: tmp + "/codex",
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
    const cli = (name, code) =>
        writeFileSync(`${tmp}/${name}`, "#!/usr/bin/env php\n<?php\n" + code, {
            mode: 0o700,
        });
    cli(
        "claude",
        String.raw`
$file = getenv('CLAUDE_CONFIG_DIR').'/.credentials.json';
if (in_array('status', $argv)) { readfile($file); exit(0); }
echo "If the browser didn't open, visit: \e]8;;https://claude.com/cai/oauth/authorize?code=true\x07https://claude.com/cai\e]8;;\x07\r\n";
while (true) {
    echo 'Paste code here if prompted > ';
    $code = trim(fgets(STDIN));
    if ($code === 'good#code') break;
    echo "Invalid code\r\n";
}
file_put_contents($file, '{"loggedIn":true,"authMethod":"claude.ai"}');
`,
    );
    cli(
        "codex",
        String.raw`
$file = getenv('CODEX_HOME').'/auth.json';
if (in_array('status', $argv)) { fwrite(STDERR, file_get_contents($file)); exit(0); }
echo "1. Open\r\n   \e[94mhttps://auth.openai.com/codex/device\e[0m\r\n2. Enter \e[90m(expires)\e[0m\r\n   \e[94mABCD-12345\e[0m\r\n";
while (!is_file(__DIR__.'/approved')) usleep(50000);
file_put_contents($file, 'Logged in using ChatGPT');
`,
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
    const shot = async (name) => {
        if (!process.env.SHOT_DIR) return;
        for (const width of [1440, 768, 390]) {
            await fit(width);
            await page.screenshot({
                path: `${process.env.SHOT_DIR}/${name}-${width}.png`,
            });
        }
    };
    const running = () =>
        execFileSync("pgrep", ["-f", `${tmp}/(claude|codex)`, "-c"], {
            encoding: "utf8",
        }).trim();
    const stopped = async () => {
        for (let i = 0; i < 50; i++) {
            try {
                running();
            } catch {
                return; // pgrep finds nothing
            }
            await new Promise((done) => setTimeout(done, 200));
        }
        assert.fail("A sign-in process was left running");
    };
    await fit(1440);
    await page.goto(base + "/login");
    await page.type("[name=email]", "test@example.test");
    await page.type("[name=password]", env.BROWSER_PASSWORD);
    await page.keyboard.press("Enter");
    await visible("header .new-video");
    await page.goto(base + "/ai-provider");

    await click("[data-platform=anthropic]");
    await button("Add profile");
    await page.type("[name=label]", "Owner");
    await button("Continue to sign-in");
    await visible(".sign-in [name=code]");
    assert.equal(
        await page.$eval(".sign-in a", (a) => a.href),
        "https://claude.com/cai/oauth/authorize?code=true",
    );
    // The detached process must not hold the web server's port open.
    const pids = execFileSync("pgrep", ["-f", "artisan studio:subscription-login"], {
        encoding: "utf8",
    });
    for (const pid of pids.trim().split("\n")) {
        let open = "";
        try {
            open = execFileSync("ls", ["-l", `/proc/${pid}/fd`], {
                encoding: "utf8",
            });
        } catch {} // a short-lived shell
        assert(!open.includes("socket:"), open);
    }
    await page.type("[name=code]", "half");
    await button("Finish sign-in");
    await has("Copy the whole code from Claude");
    await page.$eval("[name=code]", (e) => (e.value = "wrong#code"));
    await button("Finish sign-in");
    await has("Claude did not accept that code");
    await shot("claude");
    await page.waitForSelector("[name=code]:not(:disabled)");
    await page.$eval("[name=code]", (e) => (e.value = "good#code"));
    await button("Finish sign-in");
    await has("Signed in with Claude");
    await page.waitForFunction(() => !document.querySelector("dialog[open]"));
    await stopped();
    await shot("claude-done");
    await fit(1440);
    await button("Sign out");
    await has("Not signed in");

    await click("[data-platform=openai]");
    await button("Add profile");
    await page.type("[name=label]", "Studio");
    await button("Continue to sign-in");
    await has("ABCD-12345");
    await shot("codex");
    await click("dialog [aria-label=Close]");
    await page.waitForFunction(() => !document.querySelector("dialog[open]"));
    await stopped();
    await fit(1440);
    await button("Sign in");
    await has("ABCD-12345");
    writeFileSync(tmp + "/approved", "");
    await has("Signed in with ChatGPT");
    await stopped();
    // A refused code is expected to answer 422.
    assert.deepEqual(
        errors.filter((e) => !e.startsWith("422 ")),
        [],
    );
    console.log("Claude and Codex sign-in, retry, cancel and sign-out passed");
} finally {
    await browser?.close();
    server?.kill();
    rmSync(tmp, { recursive: true, force: true });
}
