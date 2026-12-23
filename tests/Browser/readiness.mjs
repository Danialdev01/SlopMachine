import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";

async function fixture({ page, php, visible, base }) {
    await visible("header .new-video");
    const id = String(
        php(String.raw`
 use App\Services\Films\Films;
 $b=DB::table('brands')->sole();
 $id=Films::save($b,null,['writer'=>'manual','model'=>null,'template'=>'animated_3d','links'=>[],'language'=>'en','seconds'=>60,'title'=>'The spare key','description'=>'A locksmith finds a spare key'],[]);
 $f=Films::find($b,$id);
 Films::plan($b,$f,App\Services\Films\FilmContract::check(require 'tests/Fixtures/deadline.php'),$f->version);
 echo $id;`),
    );
    return base + "/create/" + id;
}

function suite({ check, tmp }, filter) {
    for (const path of [
        "framework/views",
        "framework/cache/data",
        "framework/testing",
        "app/private",
        "logs",
    ])
        mkdirSync(tmp + "/suite/" + path, { recursive: true });
    const output = execFileSync(
        "php",
        ["artisan", "test", "--fail-on-skipped", "--filter=" + filter],
        {
            encoding: "utf8",
            env: {
                ...process.env,
                LARAVEL_STORAGE_PATH: tmp + "/suite",
                APP_ENV: "testing",
            },
        },
    );
    check(filter, /\d+ passed/.test(output));
}

export async function resilience(ctx) {
    const { page, php, check, capture, visible, base } = ctx;
    const url = await fixture(ctx);
    const tab = await page.browser().newPage();
    try {
        for (const p of [page, tab]) {
            await p.goto(url + "?part=script");
            await p.waitForSelector("[name=line-2]");
            await p.type(
                "[name=line-2]",
                p === page ? " First edit." : " Second edit.",
            );
        }
        for (const p of [page, tab]) {
            const response = p.waitForResponse(
                (r) =>
                    r.url().endsWith("/plan") && r.request().method() === "PUT",
            );
            await p.evaluate(() =>
                Array.from(document.querySelectorAll("button"))
                    .find((b) => b.innerText.trim() === "Save")
                    .click(),
            );
            await response;
            await p.waitForNetworkIdle();
        }
        check(
            "conflicting tab warned",
            await tab.evaluate(() =>
                document.body.innerText.includes("another window"),
            ),
        );
        const plan = String(php("echo DB::table('films')->value('plan');"));
        check(
            "first save preserved",
            plan.includes("First edit.") && !plan.includes("Second edit."),
        );
    } finally {
        await tab.close();
    }
    php(String.raw`
 $f=DB::table('films')->sole();
 DB::table('film_jobs')->insert(['id'=>(string)Str::uuid(),'kind'=>'preview','film_id'=>$f->id,'version'=>$f->version,'state'=>'running','lease_until'=>now()->subMinute(),'input'=>'{}','progress'=>'{}','created_at'=>now(),'updated_at'=>now()]);
 $dir=App\Services\Films\Films::folder($f->id);
 File::ensureDirectoryExists($dir);
 file_put_contents($dir.'/unfinished.mp4','partial');`);
    await page.goto(url);
    await page.waitForFunction(() =>
        document.body.innerText.includes("stopped unexpectedly"),
    );
    check(
        "expired lease released",
        String(php("echo DB::table('film_jobs')->value('state');")) ===
            "failed",
    );
    await capture("worker-loss");
    const endpoint = url.replace("/create/", "/v1/films/");
    const response = await tabRequest(
        page,
        endpoint + "/files/unfinished.mp4?download=1",
    );
    check("partial file inaccessible", response === 404);
    php("DB::table('sessions')->delete();");
    await page.goto(url);
    await visible("[name=email]");
    check(
        "expired session requires login",
        page.url().startsWith(base + "/login"),
    );
    await capture("expired");
    suite(
        ctx,
        "failed_cancelled_and_lost_work|cancelling_stops_the_ai|modal_cancellation_failure|missing_private_input|uncertain_gpu_job",
    );
}

async function tabRequest(page, url) {
    const tab = await page.browser().newPage();
    try {
        return (await tab.goto(url)).status();
    } finally {
        await tab.close();
    }
}

export async function parallel(ctx) {
    const { php, page, visible, check, capture } = ctx;
    const url = await fixture(ctx);
    php("DB::table('films')->update(['approved'=>DB::raw('version')]);");
    await page.goto(url);
    await visible(".create-generate .modal-budget");
    check(
        "no fixture spending",
        await page.$$eval(
            ".modal-budget dd",
            (items) =>
                items.slice(0, 2).length === 2 &&
                items.slice(0, 2).every((e) => e.innerText.includes("0.00")),
        ),
    );
    await capture("budget");
    suite(
        ctx,
        "ModalBudgetTest|ModalBenchmarkTest|design_containers_respect|video_split_across|design_cache_skips|modal_cancellation_failure",
    );
    const venv = ".agent/session/modal-venv/bin/python";
    const output = execFileSync(
        process.env.MODAL_TEST_PYTHON || (existsSync(venv) ? venv : "python3"),
        [
            "-B",
            "workers/modal/test_app.py",
            "--eight-stills",
            "--film",
            "--signed-eight",
        ],
        {
            encoding: "utf8",
            env: {
                ...process.env,
                EXPLAINER_ROOT: ctx.env.EXPLAINER_ROOT,
                CHROMIUM_PATH: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
                CHROMIUM_NO_SANDBOX: "1",
            },
        },
    );
    for (const label of [
        "eight stills",
        "film split",
        "real render",
        "bounded Chromium retry",
        "split contract",
    ])
        check(label, output.includes("PASS " + label));
}

export async function release(ctx) {
    const { page, base, visible, check, capture, verifyScenario } = ctx;
    const url = await fixture(ctx);
    for (const [label, width, height] of [
        ["desktop", 1440, 900],
        ["tablet", 768, 1024],
        ["phone", 390, 844],
    ]) {
        await page.setViewport({ width, height });
        for (const [step, path, selector] of [
            ["idea", base + "/create", ".create-idea"],
            ["script", url + "?part=script", "[name=line-2]"],
            ["cast", url + "?part=cast", ".create-cast"],
            ["voices", url + "?part=voices", ".create-parts"],
            ["preview", url, ".create-preview"],
        ]) {
            await page.goto(path);
            await visible(selector);
            await page.evaluate(() => document.fonts.ready);
            check(
                step + " fits " + label,
                await page.evaluate(
                    () =>
                        document.documentElement.scrollWidth <= innerWidth + 1,
                ),
            );
            await capture(step + "-" + label);
        }
    }
    const missing = [];
    for (const scenario of [
        "baseline",
        "deadline",
        "idea",
        "writers",
        "script",
        "designs",
        "voices",
        "preview",
        "export",
        "explainer",
        "animated",
        "orbital",
        "templates",
        "hyperframes",
        "schedule",
        "parallel",
        "resilience",
        "live-writer",
        "live-voice",
        "live-modal",
        "quality",
    ]) {
        try {
            verifyScenario(scenario);
        } catch {
            missing.push(scenario);
        }
    }
    check(
        "required evidence missing or invalid: " + missing.join(", "),
        missing.length === 0,
    );
}
