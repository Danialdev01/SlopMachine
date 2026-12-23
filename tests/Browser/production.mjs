import { script, designs, voices, preview, exportFilm } from "./filmflow.mjs";
import { templates, schedule, hyperframes } from "./studioChecks.mjs";
import { animated, explainer, orbital, quality } from "./media.mjs";
import { parallel, resilience, release } from "./readiness.mjs";
import writers from "./writers.mjs";
import idea from "./idea.mjs";
import deadline from "./deadline.mjs";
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
import { createHash, createHmac } from "node:crypto";
const [, , name, flag, ...extra] = process.argv;
assert(
    name &&
        /^[a-z0-9-]+$/.test(name) &&
        !extra.length &&
        (!flag || flag === "--verify-evidence"),
);
const dir = resolve(".agent/session/production", name);
const assertions = [],
    artifacts = [],
    errors = [];
const report = dir + "/results.json";
const digest = (file) =>
    createHash("sha256").update(readFileSync(file)).digest("hex");
const live = ["live-modal", "live-writer", "live-voice"].includes(name);
const sizes = { desktop: [1440, 900], tablet: [768, 1024], phone: [390, 844] };
function verify(data, name, dir) {
    assert.equal(data.scenario, name);
    assert.equal(data.status, "passed");
    assert.deepEqual(data.errors, []);
    assert.equal(data.skipped, false);
    assert(data.assertions.length && data.artifacts.length);
    for (const check of data.assertions)
        assert(check.label && check.passed === true && !check.skipped);
    for (const item of data.artifacts) {
        assert(/^[\w-]+\.\w+$/.test(item.file));
        const path = dir + "/" + item.file;
        assert(readFileSync(path).length > 0);
        assert.equal(digest(path), item.sha256);
    }
    if (name === "baseline")
        for (const label of Object.keys(sizes))
            assert(data.artifacts.some((a) => a.file === label + ".png"));
}
if (live) {
    assert.equal(
        flag,
        "--verify-evidence",
        "Live checks require explicit offline verification",
    );
    const key = process.env.PRODUCTION_EVIDENCE_KEY;
    assert(key?.length >= 32, "Missing trusted evidence key");
    const raw = readFileSync(report);
    assert.equal(
        createHmac("sha256", key).update(raw).digest("hex"),
        readFileSync(report + ".sig", "utf8").trim(),
    );
    const data = JSON.parse(raw);
    assert(
        data.authorized === true &&
            data.providerRequestId &&
            data.live === true,
    );
    verify(data, name, dir);
    process.exit(0);
}
assert(!flag);
const scenarios = {
    release,
    script,
    designs,
    voices,
    preview,
    export: exportFilm,
    templates,
    schedule,
    hyperframes,
    animated,
    explainer,
    orbital,
    quality,
    parallel,
    resilience,
    writers,
    idea,
    deadline,
    baseline: async ({ page, base, click, visible, check, capture }) => {
        await click("header .new-video");
        await visible(".create [name=title]");
        check("Create route", page.url().split("?")[0] === base + "/create");
        for (const [label, [width, height]] of Object.entries(sizes)) {
            await page.setViewport({ width, height });
            await page.evaluate(() => document.fonts.ready);
            await page.waitForNetworkIdle();
            check(
                label + " fits",
                await page.evaluate(
                    () =>
                        document.documentElement.scrollWidth <=
                            innerWidth + 1 &&
                        document.querySelector("[name=description]")
                            .offsetWidth > 0,
                ),
            );
            await capture(label);
        }
    },
};
assert(Object.hasOwn(scenarios, name), "Unknown scenario");
mkdirSync(dir, { recursive: true });
rmSync(report, { force: true });
const { default: puppeteer } = await import(
    process.env.PUPPETEER_MODULE ||
        "../../workers/film3d/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js"
);
mkdirSync("storage/app/private", { recursive: true });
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
    EXPLAINER_ROOT:
        process.env.EXPLAINER_ROOT || resolve("storage/app/explainer-video"),
    YOUTUBE_DRIVER: "fake",
    MODAL_ENABLED: "false",
    ELEVENLABS_ENABLED: "false",
    YOUTUBE_API_PUBLISHING: "false",
    BROWSER_PASSWORD: randomBytes(24).toString("hex"),
};
if (name === "idea") env.CLAUDE_BINARY = tmp + "/claude";
if (name === "writers")
    Object.assign(env, {
        CLAUDE_BINARY: tmp + "/claude",
        CODEX_BINARY: tmp + "/codex",
        OPENAI_ENABLED: "true",
        ANTHROPIC_ENABLED: "true",
        OPENROUTER_ENABLED: "true",
    });
if (["script", "designs", "voices", "preview", "export"].includes(name))
    Object.assign(env, {
        FILM_WORKER: resolve("tests/Fixtures/film-worker.py"),
        CLAUDE_BINARY: tmp + "/claude",
    });
delete env.PHP_CLI_SERVER_WORKERS;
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
        executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
        userDataDir: tmp + "/profile",
        args: process.env.CHROMIUM_NO_SANDBOX !== "0" ? ["--no-sandbox"] : [],
    });
    server.stderr.resume();
    const page = await browser.newPage();
    page.setDefaultTimeout(45000);

    page.on("console", (msg) => {
        if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
        if (r.status() >= 400) errors.push(r.status() + " " + r.url());
    });
    const visible = (sel) => page.waitForSelector(sel, { visible: true });
    const click = async (sel) => {
        await visible(sel);
        await page.click(sel);
    };
    await page.goto(base);
    await page.type("[name=email]", "test@example.test");
    await page.type("[name=password]", env.BROWSER_PASSWORD);
    await page.keyboard.press("Enter");

    const check = (label, value) => {
        assertions.push({ label, passed: value === true });
        writeFileSync(
            dir + "/assertions.json",
            JSON.stringify(assertions, null, 2),
        );
        if (value !== true)
            writeFileSync(
                report,
                JSON.stringify(
                    {
                        scenario: name,
                        status: "failed",
                        assertions,
                        artifacts,
                        errors,
                    },
                    null,
                    2,
                ),
            );
        assert.equal(value, true, label);
    };
    const registerArtifact = (file) => {
        assert(/^[\w-]+\.\w+$/.test(file));
        artifacts.push({ file, sha256: digest(dir + "/" + file) });
    };
    const capture = async (label) => {
        assert(/^[\w-]+$/.test(label));
        const file = label + ".png",
            path = dir + "/" + file;
        await page.screenshot({ path, fullPage: true });
        registerArtifact(file);
    };
    const verifyScenario = (scenario) => {
        if (scenario.startsWith("live-")) {
            execFileSync(
                process.execPath,
                [process.argv[1], scenario, "--verify-evidence"],
                { stdio: "pipe" },
            );
            return;
        }
        const root = resolve(".agent/session/production", scenario);
        verify(
            JSON.parse(readFileSync(root + "/results.json")),
            scenario,
            root,
        );
    };
    await scenarios[name]({
        verifyScenario,
        page,
        base,
        click,
        visible,
        check,
        capture,
        php,
        env,
        tmp,
        registerArtifact,
    });
    await page.waitForNetworkIdle();
    const data = {
        scenario: name,
        status: "passed",
        skipped: false,
        assertions,
        artifacts,
        errors,
    };
    verify(data, name, dir);
    writeFileSync(report, JSON.stringify(data, null, 2));
    console.log(report);
} catch (error) {
    writeFileSync(
        report,
        JSON.stringify(
            {
                scenario: name,
                status: "failed",
                assertions,
                artifacts,
                errors,
                reason: error.name,
            },
            null,
            2,
        ),
    );
    throw error;
} finally {
    await browser?.close();
    server?.kill();
    rmSync(tmp, { recursive: true, force: true });
}
