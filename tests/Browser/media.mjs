import { run } from "../../workers/film3d/tests/run.mjs";
import { resolve, join } from "node:path";
import {
    readFileSync,
    writeFileSync,
    mkdirSync,
    copyFileSync,
    existsSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

const evidence = resolve(".agent/session/production/rendered");
const fixture = JSON.parse(
    readFileSync("workers/film3d/tests/fixtures/short.en.json"),
);
const words = {
    hook: ["WHY", "DO", "CATS", "LOVE", "BOXES"],
    questions: ["SAFETY?", "WARMTH?", "CURIOSITY?", "ALL."],
    win: ["ONE|BOX", "HIDE", "NAP", "POUNCE"],
    action: "FOLLOW",
    keyword: "MEOW",
};
const lines = [
    "Why do cats love boxes?",
    "Safety? Warmth? All of it.",
    "One box is a hideout, a bed and a hunting blind.",
    "Follow for more cats.",
];
const cats = {
    schema: "orbital.v1",
    language: "en",
    title: "Cats",
    cast: [],
    objects: [],
    shots: lines.map((line) => ({ line, speaker: "narrator", beat: "x" })),
};
const baker = { ...fixture, shots: fixture.shots.slice(0, 2) };
async function render(name, request) {
    mkdirSync(evidence, { recursive: true });
    const job = await run({
        mode: "video",
        width: 360,
        height: 640,
        fps: 30,
        browsers: 1,
        ...request,
    });
    try {
        assert.equal(job.code, 0, job.err);
        const path = join(evidence, name + ".mp4");
        copyFileSync(join(job.dir, job.out.video), path);
        writeFileSync(
            join(evidence, name + ".json"),
            JSON.stringify(job.out, null, 2),
        );
        return path;
    } finally {
        job.clean();
    }
}
const orbitalRequest = {
    film: cats,
    backend: "orbital",
    kit: resolve("docs/external/orbital/assets"),
    words,
    samples: 1,
};
const animatedRequest = { film: baker };

// Original cut-paper bakery. Dayone palette and a sunlit editorial variation.
function bakeryScene(dark) {
    const colors = dark
        ? ["#0C0C0C", "#DFDECD", "#646470", "#CF2D32", "#2B2C3E"]
        : ["#f9e6bd", "#223739", "#cf742e", "#9c3422", "#efc577"];
    return `
import { ExplainerStage } from '/core/runtime/stage.js';
const [sky,ink,brick,accent,wall]=${JSON.stringify(colors)};
const f=window.FILM;
const st=new ExplainerStage({id:'bakery', title:f.title, captions:f.captions,bg:sky});
st.start((t,s)=>{
 const c=s.ctx;
 c.save();c.scale(s.W/1080,s.H/1920);
 const path=(d,fill,stroke=ink,width=6)=>{
 const p=new Path2D(d);if(fill){c.fillStyle=fill;c.fill(p)}
 if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p)}
 };
 c.fillStyle=sky;c.fillRect(0,0,1080,1920);
 const close=t>=f.shots[1].start;
 c.translate(540,890); c.scale(1+t*.022,1+t*.022);c.translate(-540,-890);
 path('M-80 1380V565Q110 342 348 560L375 848H-80M315 1380V698Q690 160 1110 569V1380Z',wall);
 c.save();c.beginPath();c.rect(315,705,800,560);c.clip();
 for(let y=710;y<1340;y+=79){c.fillStyle=brick;for(let x=240+(y%2)*90;x<1160;x+=180)c.fillRect(x,y,171,69)}
 c.restore();
 path('M405 1200V945 C402 553 1030 553 1030 945V1200Z',sky,ink,17);
 path('M360 1190H1130V1260H360Z',brick);
 c.save(); c.translate(0,Math.sin(t*4)*7);
 path('M-20 1450L87 947Q220 877 365 984L484 1450Z',accent);
 path('M99 910L87 706Q117 613 284 655L319 735L367 802L317 811Q340 922 210 918L196 975Z',brick);
 path('M89 737L59 604Q-31 543 19 453Q54 395 124 420Q208 315 272 400Q369 372 384 468Q407 526 305 599L300 685Z',ink);
 path('M58 604L305 556M110 682L276 642M159 568L142 489M256 559L274 472',null,sky,8);
 path('M253 746Q272 730 298 747M236 816Q299 826 310 796M167 969L116 1135L297 1143L350 992L391 1020L338 1188L381 1440H42L89 1099Z',ink);
 path('M106 1015Q37 1174 132 1253L497 1236L499 1158L227 1123L252 1017',accent);
 c.restore();
 c.translate(close?-134+Math.sin(t*2)*12:0,0);
 path('M262 1148L994 1126L978 1160L255 1183Z',ink);
 if(close){
 path('M537 1104C481 903 709 813 871 950Q950 999 941 1108Q808 1150 537 1104Z',brick);
 path('M597 969L649 1048M694 920L755 1032M797 934L858 1029',null,ink,21);
 }
 for(let i=0;i<4;i++){
 c.save();c.translate(585+i*77,close?875:1089);c.translate(Math.sin(t*3+i)*14,-(t*84+i*36)%112);
 path('M0 0C66 -98 -82 -96 21 -218',null,close?ink:accent,10);c.restore()
 }
 c.restore();
 s.drawCaptions(t,f.captions,{size:56,y:1460});
});`;
}
const illustrated = (dark) => ({
    film: {
        ...baker,
        shots: baker.shots.map((s, i) => ({
            ...s,
            line: i
                ? "The bricks stored enough heat to bake the bread."
                : "Why put out the fire before baking?",
        })),
    },
    backend: "explainer",
    kit: resolve("storage/app/explainer-video"),
    scene: bakeryScene(dark),
});
import { createHash } from "node:crypto";
import { measure, checkMix } from "../../workers/hyperframes/src/audio.mjs";
import { spawnSync } from "node:child_process";

const sha = (file) =>
    createHash("sha256").update(readFileSync(file)).digest("hex");
const result = (name) =>
    JSON.parse(readFileSync(join(evidence, name + ".json")));
async function sample(ctx, name, request) {
    const { page, base, php, check, capture, visible } = ctx;
    const verify = (label, v) => check(name + " " + label, v);
    const path = join(evidence, name + ".mp4");
    if (!ctx.replay && process.env.FILM3D_REPLAY !== "1")
        await render(name, request);
    verify(
        "rendered file and worker receipt",
        existsSync(path) && existsSync(join(evidence, name + ".json")),
    );
    const output = result(name);
    verify("worker digest", sha(path) === output.sha256);
    const { streams } = JSON.parse(
        execFileSync("ffprobe", [
            "-v",
            "error",
            "-show_streams",
            "-count_frames",
            "-of",
            "json",
            path,
        ]),
    );
    const v = streams.find((s) => s.codec_type === "video"),
        a = streams.find((s) => s.codec_type === "audio");
    verify(
        "portrait H264 30fps",
        v.codec_name === "h264" &&
            v.width * 16 === v.height * 9 &&
            v.avg_frame_rate === "30/1" &&
            Number(v.nb_read_frames) === output.frames,
    );
    verify(
        "AAC synchronization",
        a.codec_name === "aac" && Math.abs(a.duration - v.duration) < 0.1,
    );
    if (name === "orbital") {
        verify(
            "381 frames and 12.7s",
            output.frames === 381 && Number(v.duration) === 12.7,
        );
        verify(
            "four beats aligned",
            output.shots.length === 4 &&
                output.shots.every(
                    (s, i) =>
                        Math.abs(s.start_ms - [0, 2520, 5100, 10500][i]) <= 17,
                ),
        );
    }
    const mix = checkMix(measure("-i", path));
    verify(
        "integrated " + mix.lufs + " LUFS, peak " + mix.true_peak + " dBTP",
        mix.true_peak <= -1 && Math.abs(mix.lufs + 14) <= 1,
    );
    const decoded = spawnSync(
        "ffmpeg",
        [
            "-hide_banner",
            "-xerror",
            "-threads",
            "2",
            "-i",
            path,
            "-vf",
            "blackdetect=d=.4:pix_th=0.04,freezedetect=n=-60dB:d=1",
            "-f",
            "null",
            "-",
        ],
        { encoding: "utf8" },
    );
    verify("full decode", decoded.status === 0);
    verify(
        "no sustained black or frozen frames",
        !/black_start:|freeze_start:/.test(decoded.stderr),
    );
    const plan = {
        ...request.film,
        words: request.words,
        caption: request.film.caption ?? "A box for a cat",
        hashtags: request.film.hashtags ?? ["#cats"],
    };
    const pair = JSON.parse(
        php(String.raw`
use App\Services\Films\Films;
$b=DB::table('brands')->sole();
$plan=json_decode(base64_decode('${Buffer.from(JSON.stringify(plan)).toString("base64")}'),true);
$id=Films::save($b,null,['title'=>$plan['title'],'description'=>'Private renderer review','writer'=>'manual','model'=>null,'template'=>'${request.backend ?? "animated_3d"}','language'=>'en','seconds'=>30,'links'=>[]],[]);
$folder=Films::folder($id);
File::ensureDirectoryExists($folder);
DB::table('films')->where('id',$id)->update(['plan'=>json_encode($plan),'approved'=>1,'version'=>1,'video'=>json_encode(['file'=>'film.mp4','cover'=>'cover.jpg','version'=>1,'voice'=>'studio','duration_ms'=>${output.duration_ms},'lufs'=>${mix.lufs}])]);
echo json_encode(compact('id','folder'));`),
    );
    copyFileSync(path, join(pair.folder, "film.mp4"));
    execFileSync("ffmpeg", [
        "-v",
        "error",
        "-ss",
        "0.7",
        "-i",
        path,
        "-frames:v",
        "1",
        "-threads",
        "1",
        join(pair.folder, "cover.jpg"),
    ]);
    await page.goto(base + "/create/" + pair.id);
    await visible(".create-publish video");
    verify(
        "authenticated download matches rendered bytes",
        await page.$eval(
            ".create-download a",
            async (a, digest) => {
                const r = await fetch(a.href);
                const hash = await crypto.subtle.digest(
                    "SHA-256",
                    await r.arrayBuffer(),
                );
                return (
                    r.ok &&
                    Array.from(new Uint8Array(hash), (b) =>
                        b.toString(16).padStart(2, "0"),
                    ).join("") === digest
                );
            },
            output.sha256,
        ),
    );
    for (const [label, width, height] of [
        ["desktop", 1440, 960],
        ["phone", 390, 844],
    ]) {
        await page.setViewport({ width, height });
        await page.click(".create-publish video");
        await page.$eval("video", async (v) => {
            v.currentTime = 0;
            v.muted = false;
            await v.play();
        });
        await page.waitForFunction(
            () => document.querySelector("video").currentTime > 0.65,
        );
        await capture(name + "-" + label);
        await page.waitForFunction(
            () => document.querySelector("video").ended,
            { timeout: 45000 },
        );
        verify(
            label + " complete playback",
            await page.$eval(
                "video",
                (v) =>
                    v.videoWidth > 0 &&
                    !v.muted &&
                    !v.error &&
                    document.documentElement.scrollWidth <= innerWidth,
            ),
        );
    }
}
const start = async (ctx) => ctx.visible("header .new-video");
export async function animated(ctx) {
    await start(ctx);
    await sample(ctx, "animated", animatedRequest);
    await compareShots(ctx, "animated", animatedRequest);
}
export async function orbital(ctx) {
    await start(ctx);
    await sample(ctx, "orbital", await editOrbital(ctx));
}
export async function explainer(ctx) {
    await start(ctx);
    await sample(ctx, "dayone", illustrated(true));
    await sample(ctx, "sunlit", illustrated(false));
    await compareShots(ctx, "dayone", illustrated(true));
    await compareShots(ctx, "sunlit", illustrated(false));
    ctx.check(
        "distinct style outputs",
        result("dayone").sha256 !== result("sunlit").sha256,
    );
}
export async function quality(ctx) {
    await start(ctx);
    const requests = {
        dayone: illustrated(true),
        sunlit: illustrated(false),
        animated: animatedRequest,
        orbital: orbitalRequest,
    };
    for (const [name, req] of Object.entries(requests))
        await sample({ ...ctx, replay: true }, name, req);
    const review = join(evidence, "human-review.json");
    ctx.check("documented human review required", existsSync(review));
    const evidenceByFilm = JSON.parse(readFileSync(review));
    for (const name of Object.keys(requests)) {
        const r = evidenceByFilm[name];
        ctx.check(
            name + " signed off by reviewer",
            !!r &&
                r.approved === true &&
                r.sha256 === result(name).sha256 &&
                [
                    "reviewer",
                    "hook",
                    "clarity",
                    "pacing",
                    "sources",
                    "payoff",
                    "captions",
                    "framing",
                    "continuity",
                    "audio",
                ].every(
                    (k) => typeof r[k] === "string" && r[k].trim().length > 0,
                ),
        );
    }
}
async function editOrbital({ page, base, php, check, visible, capture }) {
    const initial = {
        title: "Cats",
        words: { ...words, hook: ["HOW", ...words.hook.slice(1)] },
        lines: lines.map(() => ({ line: "Original." })),
    };
    const id = php(String.raw`
use App\Services\Films\{Films,Orbital};
$b=DB::table('brands')->sole();
$id=Films::save($b,null,['title'=>'Cats','description'=>'Private edit review','writer'=>'manual','model'=>null,'template'=>'orbital','language'=>'en','seconds'=>30,'links'=>[]],[]);
$plan=Orbital::check(json_decode(base64_decode('${Buffer.from(JSON.stringify(initial)).toString("base64")}'),true));
$previews=[];
foreach($plan['shots'] as $i=>$shot)$previews[]=['file'=>"shot-$i.jpg",'digest'=>Films::digest($plan,$i)];
DB::table('films')->where('id',$id)->update(['plan'=>json_encode($plan),'approved'=>1,'version'=>1,'previews'=>json_encode($previews)]);
echo $id;`).toString();
    await page.goto(base + "/create/" + id + "?part=script");
    await visible(".create-orbital-label input");
    await page.evaluate(
        (lines, word) => {
            const input = (e, text) => {
                Object.getOwnPropertyDescriptor(
                    Object.getPrototypeOf(e),
                    "value",
                ).set.call(e, text);
                e.dispatchEvent(new Event("input", { bubbles: true }));
            };
            input(document.querySelector(".create-orbital-label input"), word);
            document
                .querySelectorAll(".create-orbital-line textarea")
                .forEach((e, i) => input(e, lines[i]));
        },
        lines,
        words.hook[0],
    );
    await capture("orbital-edits");
    await Promise.all([
        page.waitForResponse(
            (r) => r.url().endsWith("/plan") && r.request().method() === "PUT",
        ),
        page.evaluate(() =>
            Array.from(document.querySelectorAll(".create-draft button"))
                .find((e) => e.innerText.trim() === "Save")
                .click(),
        ),
    ]);
    await page.waitForNetworkIdle();
    const state = JSON.parse(
        php(String.raw`
$b=DB::table('brands')->sole();
$f=App\Services\Films\Films::find($b,'${id}');
echo json_encode(['plan'=>json_decode($f->plan),'approved'=>$f->approved,'stale'=>App\Services\Films\Films::stale($f)]);`),
    );
    check(
        "saved screen words",
        JSON.stringify(state.plan.words) === JSON.stringify(words),
    );
    check(
        "four saved lines",
        JSON.stringify(state.plan.shots.map((s) => s.line)) ===
            JSON.stringify(lines),
    );
    check(
        "only changed screen stale and approval cleared",
        state.approved === null && JSON.stringify(state.stale) === "[0]",
    );
    return { ...orbitalRequest, film: state.plan, words: state.plan.words };
}

// Compare key art to equivalent points in the encoded shots after scaling away compression noise.
async function compareShots(ctx, name, request) {
    const output = result(name);
    const designs =
        request.backend === "explainer"
            ? {
                  sheet: true,
                  items: [
                      { kind: "cast", id: "hero", name: "Tomas" },
                      { kind: "set", id: "village", name: "Bakery" },
                  ],
              }
            : { captions: false };
    const gray = (file, t) =>
        execFileSync("ffmpeg", [
            "-v",
            "error",
            ...(t === undefined ? [] : ["-ss", String(t)]),
            "-i",
            file,
            "-frames:v",
            "1",
            "-vf",
            "scale=36:64,format=gray",
            "-threads",
            "1",
            "-f",
            "rawvideo",
            "-",
        ]);
    for (const [label, options] of [
        ["sheet", designs],
        ["preview", {}],
    ]) {
        const job = await run({
            mode: "stills",
            width: 360,
            height: 640,
            browsers: 1,
            ...request,
            ...options,
        });
        try {
            assert.equal(job.code, 0, job.err);
            ctx.check(
                name + " " + label + " distinct shots",
                job.out.files.length === 2 &&
                    new Set(job.out.files.map((f) => f.sha256)).size === 2,
            );
            for (const { shot, file } of job.out.files) {
                const { start_ms, end_ms } = output.shots[shot];
                const path = join(
                    evidence,
                    name + "-" + label + "-" + shot + ".jpg",
                );
                copyFileSync(join(job.dir, file), path);
                const ref = gray(path);
                const frame = gray(
                    join(evidence, name + ".mp4"),
                    (start_ms + 0.64 * (end_ms - start_ms)) / 1000,
                );
                const error =
                    ref.reduce((sum, x, i) => sum + Math.abs(x - frame[i]), 0) /
                    ref.length;
                ctx.check(
                    name +
                        " " +
                        label +
                        " shot " +
                        shot +
                        " vs master mean luma difference " +
                        error.toFixed(1),
                    ref.length === 2304 &&
                        frame.length === ref.length &&
                        error < 40,
                );
            }
        } finally {
            job.clean();
        }
    }
}
