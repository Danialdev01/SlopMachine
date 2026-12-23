import { writeFileSync, readFileSync } from "node:fs";
async function setup({ page, base, visible, check, php, tmp }, part) {
    await visible("header .new-video");
    await page.setViewport({ width: 1440, height: 940 });
    writeFileSync(
        tmp + "/claude",
        `#!/usr/bin/env php
<?php
$p=stream_get_contents(STDIN);
$r=str_contains($p,'Write the post text') ? ['title'=>'New title','titles'=>['A','B','C'],'caption'=>'Fresh caption?','hashtags'=>['key']] : ['shots'=>[['shot'=>1,'direction'=>'hushed and curious']]];
echo json_encode(['type'=>'result','subtype'=>'success','is_error'=>false,'result'=>json_encode($r)]);`,
        { mode: 0o700 },
    );
    const id = String(
        php(String.raw`
 use App\Services\Films\Films;
 $b=DB::table('brands')->sole();$writer=(string)Str::uuid();
 DB::table('studio_connections')->insert(['id'=>$writer,'brand_id'=>$b->id,'platform'=>'claude-code','label'=>'Fixture','secret'=>Crypt::encryptString('sk-ant-oat01-example-token-example'),'created_at'=>now(),'updated_at'=>now()]);
 $id=Films::save($b,null,['writer'=>$writer,'model'=>'claude-sonnet-5-5','template'=>'animated_3d','links'=>[],'language'=>'en','seconds'=>60,'title'=>'A spare key','description'=>'A locksmith finds a spare key'],[]);
 $p=require 'tests/Fixtures/deadline.php';$p['shots']=array_slice($p['shots'],0,6);
 $p['shots'][1]['speaker']='hero';
 $p['idea']['facts'][]=['text'=>'A metal key','source'=>'https://example.org/source'];
 $p['idea']['invented']=['The lost lock'];
 $f=Films::find($b,$id);
 Films::plan($b,$f,App\Services\Films\FilmContract::check($p),$f->version);
 echo $id;`),
    );
    const row = () =>
        JSON.parse(php("echo json_encode(DB::table('films')->sole());"));
    const plan = () => JSON.parse(row().plan);
    const button = async (t) => {
        const el = await page.waitForFunction(
            (t) =>
                [...document.querySelectorAll("button")].find(
                    (b) =>
                        b.offsetWidth &&
                        !b.disabled &&
                        b.innerText.trim() === t,
                ),
            {},
            t,
        );
        await el.asElement().click();
    };
    const has = (t) =>
        page.waitForFunction((t) => document.body.innerText.includes(t), {}, t);
    const url = base + "/create/" + id;
    await page.goto(url + "?part=" + part);
    const decoded = async (sel, count) => {
        await page.waitForFunction(
            (s, n) => document.querySelectorAll(s).length === n,
            { timeout: 60000 },
            sel,
            count,
        );
        check(
            sel + " decoded " + count,
            await page.$$eval(sel, async (imgs) => {
                await Promise.all(imgs.map((i) => i.decode()));
                return imgs.every((i) => i.naturalWidth > 0);
            }),
        );
    };
    return { row, plan, url, button, has, decoded };
}
export async function script(c) {
    const { page, check, php, visible, capture } = c;
    const { row, plan, button, has, url } = await setup(c, "script");
    await visible("[name=line-2]");
    check(
        "source attribution",
        await page.$eval(
            ".create-findings a",
            (a) =>
                a.href === "https://example.org/source" &&
                a.rel === "noreferrer",
        ),
    );
    check(
        "unsafe source withheld and invention marked",
        await page.$eval(
            ".create-findings",
            (e) =>
                e.innerText.includes("No source") &&
                e.innerText.includes("The lost lock") &&
                !e.querySelector('a[href^="javascript"]'),
        ),
    );
    await page.select('[aria-label="Shot 2 speaker"]', "kid");
    await page.type("[name=line-2]", " Look closer.");
    php("DB::table('films')->increment('version');");
    await button("Save");
    await has("another window");
    check("conflict prevents overwrite", !row().plan.includes("Look closer."));
    await button("Keep mine");
    await page.waitForNetworkIdle();
    await page.reload();
    await visible("[name=line-2]");
    check(
        "reload keeps speaker and narration",
        plan().shots[1].speaker === "kid" &&
            (await page.$eval("[name=line-2]", (e) =>
                e.value.includes("Look closer."),
            )),
    );
    await capture("script");
}
export async function designs(c) {
    const { page, check, visible, capture } = c;
    const { button, row, decoded, plan } = await setup(c, "cast");
    const sel = 'textarea[placeholder="What this place looks like"]';
    await visible(sel);
    const rooms = await page.$$(sel);
    await rooms[0].type("Red tile floor");
    await rooms[1].type("Blue plaster walls");
    await button("Save");
    await page.waitForNetworkIdle();
    check(
        "distinct set notes",
        row().plan.includes("Red tile floor") &&
            row().plan.includes("Blue plaster walls"),
    );
    await button("Draw the designs");
    await visible(".create-cast img");
    const images = () => JSON.parse(row().designs).images;
    const before = images();
    check(
        "complete sheet",
        before.length ===
            plan().cast.length + plan().objects.length + rooms.length,
    );
    await decoded(".create-cast img", before.length);
    await capture("designs");
    await page.type(sel, " and dark windows");
    await button("Save");
    await visible(".create-cast figcaption");
    await button("Redraw 1 out of date");
    await page.waitForFunction(
        () => !document.querySelector(".create-cast figcaption"),
        { timeout: 60000 },
    );
    check(
        "selective redraw",
        images().filter((v, i) => v.file !== before[i].file).length === 1,
    );
}
export async function voices(c) {
    const { page, visible, check, capture } = c;
    const { plan, button, has } = await setup(c, "voices");
    await visible("[name=voice]");
    check(
        "studio free, unconnected service unavailable",
        await page.$eval(
            "[name=voice]",
            (e) =>
                e.value === "studio" &&
                e.querySelector("[value=elevenlabs]").disabled,
        ),
    );
    await has("2 speakers");
    await capture("voices");
    const before = plan();
    await page.type("[name=ask_voice]", "Hushed");
    await button("Direct the voice");
    await button("Undo");
    await page.waitForNetworkIdle();
    check(
        "undo restores directions",
        JSON.stringify(plan()) === JSON.stringify(before),
    );
}
async function draw(c) {
    const f = await setup(c, "voices");
    await f.button("Draw the preview");
    await f.decoded(".create-frame img", f.plan().shots.length);
    return f;
}
export async function preview(c) {
    const { page, check, visible, click, capture } = c;
    const { button, row, has, decoded, plan } = await draw(c);
    const before = JSON.parse(row().previews);
    await page.goto(page.url().split("?")[0]);
    await decoded(".create-frame img", plan().shots.length);
    await button("Edit the draft");
    await visible("[name=line-2]");
    await page.type("[name=line-2]", " Again.");
    await click(".create-steps li:nth-child(3) button");
    await has("Out of date");
    check(
        "stale frame blocks approval",
        await page.evaluate(
            () =>
                ![...document.querySelectorAll("button")].some(
                    (b) =>
                        b.innerText.includes("Approve and make") && !b.disabled,
                ),
        ),
    );
    await capture("stale");
    await click('[aria-label="Redraw shot 2"]');
    await page.waitForFunction(
        () => !document.body.innerText.includes("Out of date"),
        { timeout: 60000 },
    );
    const after = JSON.parse(row().previews);
    check(
        "only shot two redrawn",
        after[1].file !== before[1].file &&
            Object.entries(before).every(
                ([i, v]) => i === "1" || v.file === after[i].file,
            ),
    );
    await capture("preview");
}
export async function exportFilm(c) {
    const { page, base, check, visible, click, capture, php } = c;
    const { button, row, has, url } = await draw(c);
    await button("Approve and make the video");
    await page.waitForSelector(".create-download a", { timeout: 60000 });
    const output = row();
    check(
        "approved version exported",
        output.approved === output.version &&
            JSON.parse(output.video).version === output.version,
    );
    await page.$eval(".create-publish video", async (v) => {
        v.muted = true;
        await v.play();
    });
    await page.waitForFunction(
        () => document.querySelector(".create-publish video").currentTime > 0,
    );
    const bytes = await page.$eval(".create-download a", async (a) =>
        Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer())),
    );
    const file = String(
        php(
            String.raw`$f=DB::table('films')->sole(); echo App\Services\Films\Films::file($f,json_decode($f->video)->file);`,
        ),
    );
    check(
        "download matches master",
        bytes.length > 0 && Buffer.from(bytes).equals(readFileSync(file)),
    );
    await page.type("[name=ask_post]", "Shorter");
    await button("Write the post text");
    await has("Fresh caption?");
    const updated = row();
    check(
        "post preserves export",
        JSON.parse(updated.video).file === JSON.parse(output.video).file &&
            JSON.parse(updated.video).version === updated.version &&
            updated.approved === updated.version,
    );
    await capture("publish");
    for (const path of ["/videos", "/"]) {
        await page.goto(base + path);
        await click('a[href$="' + new URL(url).pathname + '"]');
        await visible(".create-download a");
        check("reopen " + path, page.url().startsWith(url));
    }
}
