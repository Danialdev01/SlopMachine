import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, copyFileSync } from "node:fs";
import { resolve } from "node:path";
import { input } from "../../workers/hyperframes/tests/input.mjs";

function suite({ check, tmp }, command, args, extra = {}) {
    const env = {
        ...process.env,
        LARAVEL_STORAGE_PATH: tmp + "/storage",
        APP_ENV: "testing",
        MODAL_ENABLED: "false",
        ELEVENLABS_ENABLED: "false",
        YOUTUBE_DRIVER: "fake",
        YOUTUBE_PUBLIC_RELEASE: "false",
        ...extra,
    };
    const label = args.join(" ");
    try {
        const out = execFileSync(command, args, {
            env,
            timeout: 1200000,
            encoding: "utf8",
        });
        check(label, command !== "php" || /\d+ passed/.test(out));
    } catch (e) {
        console.error(e.stdout?.slice(-1500), e.stderr?.slice(-500));
        check(label, false);
    }
}
async function workflow(ctx, name, tests, browsers, path) {
    const { tmp, check, base, page, visible, capture } = ctx;
    await visible("header .new-video");
    suite(ctx, "php", [
        "artisan",
        "test",
        "--filter=" + tests,
        "--fail-on-skipped",
    ]);
    for (const test of browsers) {
        const shots = tmp + "/" + test;
        mkdirSync(shots);
        suite(ctx, process.execPath, ["tests/Browser/" + test + ".mjs"], {
            SCREENSHOT_DIR: shots,
            PUPPETEER_MODULE:
                process.env.PUPPETEER_MODULE ||
                resolve(
                    "workers/film3d/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js",
                ),
            CHROMIUM_PATH: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
            CHROMIUM_NO_SANDBOX: process.env.CHROMIUM_NO_SANDBOX || "1",
        });
        const files = readdirSync(shots).filter((f) => f.endsWith(".png"));
        check(test + " screenshots", files.length > 0);
        for (const file of files) {
            copyFileSync(
                shots + "/" + file,
                ".agent/session/production/" + name + "/" + file,
            );
            ctx.registerArtifact?.(file);
        }
    }
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(base + path);
    await visible("header .new-video");
    check(name + " studio route", new URL(page.url()).pathname === path);
    await capture("studio");
}
export async function templates(ctx) {
    await workflow(
        ctx,
        "templates",
        "ResearchTest|ReferenceAnalysisTest|TemplateApprovalTest|TemplateLibraryTest|TemplateRevisionTest|TemplateSpecTest",
        ["refinement"],
        "/templates",
    );
}
export async function schedule(ctx) {
    // The release gate runs PinnedRevisionTest and TemplateRecommendationTest separately with real masters.
    await workflow(
        ctx,
        "schedule",
        "ScheduleOccurrenceTest|ScheduleNoticeTest|ScheduledDeliveryTest|TemplateAttributionTest",
        ["topics", "calendar", "delivery"],
        "/calendar",
    );
}
export async function hyperframes(ctx) {
    const { tmp, page, check, capture, visible } = ctx;
    await visible("header .new-video");
    suite(ctx, process.execPath, [
        "--test",
        "workers/hyperframes/tests/contracts.test.mjs",
    ]);
    suite(ctx, "php", [
        "artisan",
        "test",
        "--filter=HyperFramesContractTest::test_(signed|durations|preview)|DestinationDeliveryTest",
        "--fail-on-skipped",
    ]);
    await page.setViewport({ width: 540, height: 960 });
    for (const style of ["faceless", "flat_cartoon", "generative"]) {
        const cwd = tmp + "/" + style;
        mkdirSync(cwd, { mode: 0o700 });
        const request = input(style);
        const { result, signature } = JSON.parse(
            execFileSync(
                "python3",
                ["-I", resolve("workers/hyperframes/src/limits.py")],
                { cwd, input: JSON.stringify(request), timeout: 1200000 },
            ),
        );
        check(
            style + " signed",
            signature ===
                createHmac("sha256", request.secret)
                    .update(result)
                    .digest("hex"),
        );
        const report = JSON.parse(result);
        const video = readFileSync(cwd + "/out.mp4");
        check(
            style + " integrity",
            report.video === createHash("sha256").update(video).digest("hex"),
        );
        check(
            style + " captions, audio and QA",
            !!(
                report.qa &&
                report.audio &&
                report.captions.length &&
                report.loudness
            ),
        );
        await page.goto("about:blank");
        await page.setContent(
            "<style>body{margin:0}video{width:100%}</style><video muted playsinline></video>",
        );
        const duration = await page.evaluate(async (data) => {
            const v = document.querySelector("video");
            v.src = "data:video/mp4;base64," + data;
            await v.play();
            v.pause();
            return v.duration;
        }, video.toString("base64"));
        check(style + " playback", Math.abs(duration - 15) < 0.1);
        for (const at of [1, 6, 11]) {
            await page.evaluate(
                (t) =>
                    new Promise((resolve) => {
                        const v = document.querySelector("video");
                        v.onseeked = () =>
                            requestAnimationFrame(() =>
                                requestAnimationFrame(() => resolve()),
                            );
                        v.currentTime = t;
                    }),
                at,
            );
            await capture(style + "-" + at);
        }
    }
}
