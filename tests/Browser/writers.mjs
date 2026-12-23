import { execFileSync } from "node:child_process";
import { writeFileSync, readFileSync } from "node:fs";
export default async function writers({
    page,
    base,
    click,
    visible,
    check,
    capture,
    php,
    tmp,
}) {
    const row = () =>
        JSON.parse(php("echo json_encode(DB::table('films')->sole());"));
    const value = (s) => page.$eval(s, (e) => e.value);
    const back = async () => {
        await click(".create-steps li:first-child button");
        await visible("[name=title]");
    };
    await page.setViewport({ width: 1440, height: 960 });
    await click("header .new-video");
    await click(".create-skill:has([value=animated_3d])");
    await click(".create-writer label:has([value=manual])");
    await page.type("[name=title]", "The bakery");
    await page.type("[name=description]", "How a loaf keeps cooking.");
    await click(".create-go");
    await visible("[name=reply]");
    await page.waitForFunction(
        () =>
            document
                .querySelector("[name=prompt]")
                ?.getAttribute("aria-busy") === "false",
    );
    check(
        "manual prompt",
        (await value("[name=prompt]")).includes("The bakery") &&
            row().writer === "manual" &&
            row().model === null,
    );
    await page.type("[name=reply]", "{}");
    const submit = () => click(".create-paste .create-bar .primary");
    await submit();
    await visible(".create-paste [role=alert]");
    check(
        "invalid paste rejected",
        row().plan === null &&
            (await page.$eval(
                ".create-paste [role=alert]",
                (e) => !!e.innerText.trim(),
            )),
    );
    await capture("invalid");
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
    await submit();
    await visible("[name=line-2]");
    check("valid paste", JSON.parse(row().plan).shots.length > 0);
    for (const tool of ["claude", "codex"])
        writeFileSync(
            tmp + "/" + tool,
            '#!/bin/sh\necho "Logged in using ChatGPT"\n',
            { mode: 0o700 },
        );
    const { ids, folder } = JSON.parse(
        php(String.raw`
 $b=DB::table('brands')->sole();
 App\Services\Spend::setControls($b->workspace_id,['paid_enabled'=>true]);
 foreach(['codex','claude-code','openai','anthropic','openrouter'] as $p){
 $id=$ids[$p]=(string) Str::uuid();
 DB::table('studio_connections')->insert(['id'=>$id,'brand_id'=>$b->id,'platform'=>$p,'label'=>'Fixture','secret'=>$p==='codex'?null:Crypt::encryptString('sk-ant-oat01-SENTINEL-example-token'),'created_at'=>now(),'updated_at'=>now()]);
 }
 $home=storage_path('app/private/codex/'.$ids['codex']);
 File::ensureDirectoryExists($home);
 file_put_contents($home.'/auth.json','{}');
 $folder=App\Services\Films\Films::folder(DB::table('films')->value('id'));
 File::ensureDirectoryExists($folder);
 echo json_encode(compact('ids','folder'));`),
    );
    const url = base + "/create/" + row().id;
    const save = async (action) => {
        const response = page.waitForResponse(
            (r) =>
                r.url().endsWith("/writer") && r.request().method() === "POST",
        );
        await action();
        await response;
        await page.waitForNetworkIdle();
    };
    const step = async (name, platform, selector) => {
        const idea = name === "idea";
        const provider = idea ? "[name=writer]:checked" : "[name=ai_provider]";
        const model = idea ? "[name=model]" : "[name=ai_model]";
        const open = async () => {
            await visible(selector);
            if (idea) await back();
            else await visible(provider);
        };
        await page.goto(
            url + (["draft", "idea"].includes(name) ? "?part=script" : ""),
        );
        await open();
        const id = ids[platform];
        await save(() =>
            idea
                ? click('.create-writer label:has([value="' + id + '"])')
                : page.select(provider, id),
        );
        await visible(model);
        const chosen = await page.$eval(
            model,
            (e) => e.options[e.options.length - 1].value,
        );
        if ((await value(model)) !== chosen)
            await save(() => page.select(model, chosen));
        await page.reload();
        await open();
        const film = row();
        check(
            name + " " + platform + " saved",
            film.writer === id && film.model === chosen && !!chosen,
        );
        check(
            name + " picker restored",
            (await value(provider)) === id && (await value(model)) === chosen,
        );
        check(
            name + " secret absent",
            !(await page.content()).includes("SENTINEL"),
        );
        check(
            name + " fits",
            await page.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth,
            ),
        );
        await capture(name);
    };
    await step("idea", "codex", "[name=line-2]");
    await step("draft", "claude-code", "[name=line-2]");
    await step("preview", "openai", ".create-preview");
    php("DB::table('films')->update(['approved'=>DB::raw('version')]);");
    await step("generate", "anthropic", ".create-generate");
    execFileSync("ffmpeg", [
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=teal:s=180x320:d=1",
        "-threads",
        "1",
        folder + "/film.mp4",
        "-frames:v",
        "1",
        "-threads",
        "1",
        folder + "/cover.jpg",
    ]);
    php(
        "DB::table('films')->update(['video'=>json_encode(['file'=>'film.mp4','cover'=>'cover.jpg','duration_ms'=>1000,'voice'=>'studio','lufs'=>-14,'version'=>DB::table('films')->value('version')])]);",
    );
    await step("publish", "openrouter", ".create-publish");
    await page.setViewport({ width: 390, height: 844 });
    await page.goto(url);
    await visible(".create-publish");
    await click(".create-steps li:nth-child(4) button");
    await visible(".create-generate [name=ai_provider]");
    check(
        "phone fits",
        await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
        ),
    );
    await capture("phone");
}
