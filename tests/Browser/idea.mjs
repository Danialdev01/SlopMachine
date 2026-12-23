import { writeFileSync } from "node:fs";
export default async function idea({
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
    const skill = (t) => click('.create-skill:has([value="' + t + '"])');
    const back = async () => {
        await click(".create-steps li:first-child button");
        await visible("[name=title]");
    };
    const selected = (t) =>
        page
            .$eval(".create-skill input:checked", (e) => e.value)
            .then((v) => v === t);
    const save = async (t, s) => {
        await click(".create-go");
        await visible("[name=reply]");
        await page.reload();
        await visible("[name=title], [name=reply]");
        const r = row();
        check("persist " + t + " " + s, r.template === t && r.style === s);
        if (!(await page.$("[name=title]"))) await back();
        check(
            "resume " + t,
            (await selected(t)) &&
                (await page.$eval(
                    "[name=title]",
                    (e) => e.value === "The bakery",
                )),
        );
    };
    await page.setViewport({ width: 1440, height: 900 });
    await click("header .new-video");
    await skill("explainer");
    await click(".create-go");
    check(
        "required title",
        (await page.$eval("[name=title]", (e) => e.validity.valueMissing)) &&
            (await page.$eval(".create-improve button", (e) => e.disabled)),
    );
    await page.type("[name=title]", "   ");
    await click(".create-go");
    check(
        "whitespace invalid",
        await page.$eval("[name=title]", (e) => e.validity.patternMismatch),
    );
    check(
        "blank rejected",
        String(php("echo DB::table('films')->count();")) === "0",
    );
    await page.click("[name=title]", { clickCount: 3 });
    await page.keyboard.press("Backspace");
    await page.type("[name=title]", "The bakery");
    await page.type(
        "[name=description]",
        "Why bread keeps cooking after baking.",
    );
    await click(".create-style-actions button");
    await visible(".create-style-grid img");
    const count = await page.$$eval(".create-style-grid img", async (imgs) => {
        await Promise.all(
            imgs.map((i) => {
                i.loading = "eager";
                return i.decode();
            }),
        );
        return new Set(
            imgs
                .filter((i) => i.naturalWidth > 0 && i.naturalHeight > 0)
                .map((i) => i.src),
        ).size;
    });
    check("132 distinct decoded styles", count === 132);
    await page.type("dialog [type=search]", "chalkboard");
    await page.waitForFunction(
        () => document.querySelectorAll(".create-style-grid li").length === 1,
    );
    await capture("search");
    await click(".create-style-grid button");
    await page.$eval(".create-style-chosen img", (i) => i.decode());
    check(
        "chalkboard preview",
        await page.$eval(".create-style-chosen", (e) =>
            e.innerText.includes("Chalkboard"),
        ),
    );
    await capture("desktop");
    await save("explainer", "illustrated-civilization-story");
    await click(".create-style-actions .create-quiet");
    await save("explainer", null);
    await skill("animated_3d");
    await save("animated_3d", null);
    const url = base + "/create/" + row().id;
    await page.goto(base + "/create");
    await visible("[name=title]");
    check("brand remembers 3D", await selected("animated_3d"));
    writeFileSync(
        tmp + "/claude",
        `#!/usr/bin/env php
<?php stream_get_contents(STDIN); echo json_encode(['type'=>'result','subtype'=>'success','is_error'=>false,'result'=>json_encode(['title'=>'Bread that bakes itself','description'=>'Why a loaf keeps cooking after the oven.','style'=>'stick-qa-history'])]);`,
        { mode: 0o700 },
    );
    php(
        String.raw`DB::table('studio_connections')->insert(['id'=>(string) Str::uuid(),'brand_id'=>DB::table('films')->value('brand_id'),'platform'=>'claude-code','label'=>'Fixture','secret'=>Crypt::encryptString('sk-ant-oat01-example-token-example'),'created_at'=>now(),'updated_at'=>now()]);`,
    );
    await page.goto(url);
    await back();
    await click(".create-writer label:has(input:not([value=manual]))");
    await click(".create-improve button");
    await page.waitForFunction(
        () =>
            document.querySelector("[name=title]")?.value ===
            "Bread that bakes itself",
    );
    check("fixture improvement", row().title === "Bread that bakes itself");
    await click(".create-improve button:nth-of-type(2)");
    await page.waitForFunction(
        () => document.querySelector("[name=title]")?.value === "The bakery",
    );
    await page.waitForNetworkIdle();
    await click(".create-writer label:has([value=manual])");
    await save("animated_3d", null);
    php(
        String.raw`DB::table('films')->update(['writer'=>'manual','model'=>null,'plan'=>json_encode(App\Services\Films\FilmContract::check(require 'tests/Fixtures/deadline.php')),'version'=>1,'designs'=>'{"images":[],"fixture":1}','scene'=>'{"fixture":1}']);`,
    );
    await page.goto(url);
    await back();
    await click(".create-writer label:has([value=manual])");
    await skill("orbital");
    await page.setViewport({ width: 390, height: 844 });
    await capture("phone");
    const before = row();
    for (const accept of [false, true]) {
        const dialog = new Promise((resolve) =>
            page.once("dialog", async (d) => {
                resolve(d.message());
                await (accept ? d.accept() : d.dismiss());
            }),
        );
        if (accept) await save("orbital", null);
        else await click(".create-go");
        check(
            "switch warning " + accept,
            (await dialog).includes("deletes this draft"),
        );
        await page.waitForNetworkIdle();
        const r = row();
        check(
            accept ? "cleared" : "preserved",
            ["plan", "designs", "scene"].every(
                (k) => before[k] && r[k] === (accept ? null : before[k]),
            ) && r.template === (accept ? "orbital" : "animated_3d"),
        );
    }
    await page.goto(base + "/create");
    await visible("[name=title]");
    check("brand remembers Orbital", await selected("orbital"));
}
