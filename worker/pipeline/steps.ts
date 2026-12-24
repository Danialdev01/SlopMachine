import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { and, desc, eq, lt } from "drizzle-orm";
import { codex } from "../../server/codex.ts";
import { getSettings } from "../../server/connections.ts";
import { db } from "../../server/db/index.ts";
import { render, video, videoFile, videoStep } from "../../server/db/schema.ts";
import { elevenlabs, reserveFor } from "../../server/elevenlabs.ts";
import { modal } from "../../server/modal.ts";
import { wake } from "../../server/queue.ts";
import { createEpisodeRender } from "../../server/renders.ts";
import type { Script, Sound, StepName } from "../../server/types.ts";
import { dataOf, type Check } from "../../server/videos.ts";
import { checkScript, checkSound, filmAnswer, scriptAnswer, soundAnswer, type FilmAnswer } from "./answers.ts";
import { animatePrompt, CAST_FILES, CATALOG, corrections, reviewPrompt, scenesPrompt, scriptChanges, scriptPrompt, soundPrompt } from "./prompts.ts";
import { checksOf, Fail, failing, Pause, Wait, type JobResult, type Run } from "./run.ts";
import { pack } from "./tar.ts";

export const FILM_ROUNDS = 6, SOUND_ROUNDS = 3, FPS = 30;
/** The film runs on a little after the last word, so the picture and the music can end. */
const TAIL = 1.2;
/** Modal removes its files after 14 days. Older results are made again. */
const KEPT_MS = 10 * 24 * 3600_000;

/** A failed check in a few lines for the page. Codex gets the whole report. */
const told = ({ name, text }: Check) => {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean), bad = lines.filter((line) => /FAIL|error|NOT LISTED/i.test(line));
  const short = (bad.length ? bad : lines).slice(0, 4).join("\n");
  return `${name[0]!.toUpperCase()}${name.slice(1)}: ${short.length > 500 ? `${short.slice(0, 499)}…` : short}`;
};

/* 1. Script */

async function script(run: Run) {
  await run.once("project", async () => {
    // The folder also marks that there is something to clean up once the video is deleted, so it comes first.
    await mkdir(run.dir, { recursive: true });
    await codex.createProject(run.id);
  });
  const known = await run.once("catalog", () => readCatalog(run.id));
  const check = (s: Script) => checkScript(s, { worlds: new Set(known.worlds), cast: new Set(known.cast) });
  const old = run.video.script, turn = { search: true, write: false, minutes: 40 };
  if (!run.data.done!.write) await run.say(run.data.recheck ? "Checking the facts" : "Researching and writing the script");
  let answer = await run.codex("write", scriptAnswer, async () => ({ ...turn, prompt: old ? scriptChanges(run.data, old) : scriptPrompt(run.video.topic, run.data, await offer(run.id, known.cast)) }));
  let problems = check(toScript(answer));
  for (const name of ["fix-1", "fix-2"]) {
    if (!problems.length) break;
    answer = await run.codex(name, scriptAnswer, async () => ({ ...turn, prompt: corrections(problems) }));
    problems = check(toScript(answer));
  }
  const made = toScript(answer);
  // Without lines there is nothing an admin could correct by hand.
  if (!made.lines.some((line) => line.text.trim())) throw new Fail("Codex did not write a usable script.", "round");
  await db.update(video).set({ script: made, title: made.title.trim().slice(0, 100) || null }).where(and(eq(video.id, run.id), eq(video.state, "working")));
  await run.ask("script", { problems });
}

const toScript = (answer: ReturnType<typeof scriptAnswer.parse>): Script => ({ ...answer, lines: answer.lines.map(({ text }, i) => ({ id: `l${i + 1}`, text: text.replace(/\s+/g, " ").trim() })) });

const catalogPart = (catalog: string, title: string) => catalog.split(/^## /m).find((part) => part.startsWith(title))?.trim() ?? "";
const readText = async (project: string, file: string) => (await codex.getFile(project, file)).toString("utf8");

/** Codex cannot open files while it searches the web, so the lists it chooses from go into the message. */
async function offer(project: string, cast: string[]) {
  const catalog = await readText(project, CATALOG);
  // The last two columns name modules and pictures, which only matter when the film is built.
  const rows = (title: string) => catalogPart(catalog, title).split("\n").filter((line) => line.startsWith("|")).map((line) => line.split(" | ").slice(0, 3).join(" | ")).join("\n");
  return `Places:\n${rows("Places")}\n\nCharacters:\n${rows("Characters")}\n\nKeys for the cast: ${cast.join(", ")}`;
}

/** The names of the ready places and characters, read from the pack in the work folder. */
async function readCatalog(project: string) {
  const places = catalogPart(await readText(project, CATALOG), "Places");
  const worlds = [...places.matchAll(/^\| `([\w-]+)` \|/gm)].map((match) => match[1]!);
  const cast: string[] = [];
  for (const file of CAST_FILES) {
    const body = /export const CAST\w* = \{([\s\S]*?)\};/.exec(await readText(project, file))?.[1] ?? "";
    cast.push(...[...body.matchAll(/(\w+)\s*:/g)].map((match) => match[1]!));
  }
  if (!worlds.length || !cast.length) throw new Fail("The skill pack looks different from the version this app knows. Its list of places or characters could not be read.");
  return { worlds, cast };
}

/* 2. Voice */

type Timeline = { dur: number; film_dur?: number; words: { t0: number; t1: number }[] };
const timelineOf = async (run: Run) => JSON.parse((await run.read("work/timeline.json")).toString("utf8")) as Timeline;

async function voice(run: Run) {
  const { voiceId } = await getSettings(), lines = run.video.script!.lines, text = lines.map((line) => line.text).join("\n");
  if (!voiceId) throw new Pause("No voice is chosen. Choose one in Settings, then press Continue.");
  const take = `work/take-${run.step.round}`;
  await run.say("Recording the voice");
  await run.buy("voice", `${take}.mp3`, reserveFor({ kind: "speech", text }), async () => {
    const { audio, alignment, credits } = await elevenlabs.speak({ voiceId, text });
    return { audio, credits, extra: { [`${take}.json`]: JSON.stringify(alignment) } };
  });
  const bundle = await run.once("bundle", async () => {
    const { data, sha256 } = pack("voice", { "take.mp3": await run.read(`${take}.mp3`), "alignment.json": await run.read(`${take}.json`) });
    await modal.putBundle(sha256, data);
    return sha256;
  });
  const before = lines.slice(0, -1).map((line) => line.text).join(" ").split(/\s+/).filter(Boolean).length;
  const job = await run.job("voice", async () => ({ kind: "voice", bundle, input: { lines, pauses: before ? [{ word: before, seconds: 0.25 }] : [], wordsPerMinute: 240 } }), "Timing the voice", true);
  if ("error" in job) throw new Fail(`${job.error} Trying again records the voice once more.`, "round");
  await run.once("files", async () => {
    await run.collect(job, "vo.mp3", "vo.mp3", "voice");
    await run.collect(job, "vo.wav", "work/vo.wav");
    await run.collect(job, "timeline.json", "work/voice-timeline.json");
    const timeline = JSON.parse((await run.read("work/voice-timeline.json")).toString("utf8")) as Timeline;
    timeline.film_dur = Math.round(((timeline.words.at(-1)?.t1 ?? timeline.dur) + TAIL) * FPS) / FPS;
    const body = JSON.stringify(timeline);
    await run.write("work/timeline.json", body);
    await codex.putFile(run.id, `episodes/${run.id}/timeline.json`, Buffer.from(body));
    await codex.putFile(run.id, "brief/script.json", Buffer.from(JSON.stringify(run.video.script, null, 2)));
    await db.update(video).set({ seconds: timeline.film_dur }).where(eq(video.id, run.id));
  });
  await run.next("scenes", { turn: 1 });
}

/* 3 and 4. Scenes, then movement: Codex changes the film, Modal draws and checks it, Codex looks at the result. */

async function film(run: Run, stage: "scenes" | "animate") {
  const { turn, data } = run, timeline = await timelineOf(run), seconds = timeline.film_dur!;
  const input = { project: run.id, script: run.video.script!, seconds, words: timeline.words.length, data, turn, rounds: FILM_ROUNDS };
  if (!data.done?.draw) await run.say(turn > 1 ? "Codex is looking at the pictures" : stage === "scenes" ? "Codex is building the scenes" : "Codex is animating the film");
  const answer = await run.codex("draw", filmAnswer, async () => ({
    write: true, minutes: 90, images: data.before?.review?.slice(0, 9),
    prompt: data.before && !(stage === "animate" && data.notes) ? reviewPrompt(input, stage) : stage === "scenes" ? scenesPrompt(input) : animatePrompt(input),
  }));
  const bundle = await run.once("bundle", async () => {
    // Codex may write in this folder, but the length of the film and the times of its words are not its to change.
    await codex.putFile(run.id, `episodes/${run.id}/timeline.json`, await run.read("work/timeline.json"));
    const { data: body, sha256 } = await codex.bundle(run.id);
    await modal.putBundle(sha256, body);
    return sha256;
  });
  const last = data.before, same = Boolean(last?.bundle === bundle && last.checks && !last.error && answer.done);
  let error: string | null = null, checks: Check[] = last?.checks ?? [], pictures = last?.pictures ?? [], review = last?.review ?? [], times = last?.times ?? [];
  if (!same) {
    times = stillTimes(answer, seconds, stage);
    const drawn = await run.job("stills", async () => ({ kind: "stills", bundle, input: { times, quality: "preview", checks: true } }), "Drawing and checking pictures", true);
    if ("error" in drawn) { error = drawn.error; checks = []; pictures = []; review = []; times = []; }
    else {
      checks = checksOf(drawn.result);
      ({ pictures, review } = await run.once("review", () => showPictures(run, stage, drawn, checks, times)));
    }
  }
  // While the scenes are built the camera has not got its final moves yet, so its check only informs.
  const wrong = failing(checks).filter((check) => stage === "animate" || check.name !== "camera"), ready = !error && !wrong.length && answer.done && turn > 1;
  const problems = [...(error ? [`The film could not be drawn: ${error}`] : []), ...wrong.map(told), ...answer.problems];
  Object.assign(data, { summary: answer.summary, checks, pictures, times, problems });
  await run.save();

  if (!ready && turn < FILM_ROUNDS) {
    return run.next(stage, { turn: turn + 1, before: { bundle, checks, pictures, review, times, error, problems: answer.problems } });
  }
  if (stage === "scenes") {
    if (ready && !(await getSettings()).stillsApproval) return run.next("animate", { turn: 1 });
    return run.ask("stills");
  }
  if (answer.thumbnailTime !== null) await run.once("thumbnail", () => saveThumbnailTime(run, answer.thumbnailTime!));
  if (ready) return run.next("sound");
  throw new Fail(`After ${FILM_ROUNDS} rounds the film still has open problems.`, "checks");
}

/** What Codex asked for, plus even steps over the whole film, so nothing stays unseen. */
export function stillTimes(answer: Pick<FilmAnswer, "stills">, seconds: number, stage: "scenes" | "animate") {
  const end = seconds - 1 / FPS, even = stage === "animate" ? 12 : 6, times = new Set<number>();
  const add = (t: number) => { if (Number.isFinite(t)) times.add(Math.round(Math.min(end, Math.max(0, t)) * 100) / 100); };
  for (let i = 0; i < even; i++) add((end * i) / (even - 1));
  for (const t of answer.stills) if (times.size < 24) add(t);
  return [...times].map((t) => Math.min(t, Math.floor(end * 100) / 100)).sort((a, b) => a - b);
}

/** Puts the pictures on the video's page and into Codex's work folder. */
async function showPictures(run: Run, stage: string, job: JobResult, checks: Check[], times: number[]) {
  const round = run.step.round, folder = `review/${stage}-${round}`, pictures: string[] = [], review: string[] = [];
  const files = job.files.filter((file) => /^(sheet|still-\d+)\.jpg$/.test(file.name)).sort((a, b) => (a.name === "sheet.jpg" ? -1 : b.name === "sheet.jpg" ? 1 : a.name.localeCompare(b.name)));
  for (const { name } of files) {
    const as = `stills/${stage}-${round}-${name}`;
    await run.collect(job, name, as, name === "sheet.jpg" ? "sheet" : "still");
    await codex.putFile(run.id, `${folder}/${name}`, await run.read(as));
    if (name !== "sheet.jpg") pictures.push(as);
    review.push(`${folder}/${name}`);
  }
  await codex.putFile(run.id, `${folder}/checks.json`, Buffer.from(JSON.stringify({ times, checks }, null, 2)));
  const all = await db.select({ name: videoFile.name }).from(videoFile).where(and(eq(videoFile.videoId, run.id), eq(videoFile.kind, "still")));
  await run.forget(all.map((file) => file.name).filter((name) => !pictures.includes(name)));
  return { pictures, review };
}

async function saveThumbnailTime(run: Run, thumbnailTime: number) {
  const { script } = run.video;
  await db.update(video).set({ script: { ...script!, publish: { ...script!.publish, thumbnailTime } } }).where(eq(video.id, run.id));
}

/* 5. Sound */

/** The newest finished round of a step before this one, unless Modal may have removed its files. */
async function earlier(run: Run, step: StepName) {
  const [row] = await db.select().from(videoStep).where(and(eq(videoStep.videoId, run.id), eq(videoStep.step, step), ...(step === run.step.step ? [lt(videoStep.round, run.step.round)] : [])))
    .orderBy(desc(videoStep.round)).limit(1);
  return row ? { data: dataOf(row), round: row.round, fresh: Date.now() - row.startedAt.getTime() < KEPT_MS } : null;
}

const DEFAULT_SECONDS = { hit: 1.5, whoosh: 1, bed: 8 };

async function sound(run: Run) {
  const { data, turn } = run;
  if (turn === 1 && !data.notes && !data.before) {
    // Only the picture changed. The voice is the same, so the sound still fits and need not be paid for again.
    const old = await earlier(run, "sound"), mix = old?.fresh ? old.data.done?.mix : undefined;
    if (mix) { await run.once("mix", async () => mix); return run.next("render"); }
  }
  const timeline = await timelineOf(run), seconds = timeline.film_dur!, words = timeline.words.length, script = run.video.script!;
  if (!data.done?.plan) await run.say("Codex is planning the sound");
  const asked = { search: false, write: false, minutes: 30 };
  let plan = toSound(await run.codex("plan", soundAnswer, async () => ({ ...asked, prompt: soundPrompt({ project: run.id, script, seconds, words, data }) })));
  let problems = checkSound(plan, words, seconds);
  for (const name of ["fix-1", "fix-2"]) {
    if (!problems.length) break;
    plan = toSound(await run.codex(name, soundAnswer, async () => ({ ...asked, prompt: corrections(problems) })));
    problems = checkSound(plan, words, seconds);
  }
  if (problems.length) { data.problems = problems; throw new Fail("Codex did not make a usable sound plan.", "round"); }
  await db.update(video).set({ sound: plan }).where(eq(video.id, run.id));

  // Files are named after what was asked for, so a sound that stays the same is never bought twice.
  const length = Math.ceil(seconds + plan.music.startAt + 1), music = soundFile("music", plan.music.prompt, length);
  await run.say("Making the music");
  await run.buy("music", music, reserveFor({ kind: "music", seconds: length }), () => elevenlabs.music({ prompt: plan.music.prompt, seconds: length }));
  const effects = new Map(plan.cues.map((cue) => [cue.file, { prompt: cue.prompt, seconds: cue.seconds ?? DEFAULT_SECONDS[cue.kind] }]));
  let count = 0;
  for (const [name, effect] of effects) {
    await run.say(`Making sound effect ${++count} of ${effects.size}`);
    await run.buy(`effect ${name}`, soundFile("effect", effect.prompt, effect.seconds), reserveFor({ kind: "effect", ...effect }), () => elevenlabs.effect(effect));
  }
  const bundle = await run.once("bundle", async () => {
    const files: Record<string, Buffer | string> = { "vo.wav": await run.read("work/vo.wav"), "timeline.json": await run.read("work/timeline.json"), "music.mp3": await run.read(music), "sound.json": JSON.stringify(forMixer(plan)) };
    for (const [name, effect] of effects) files[`sfx/${name}`] = await run.read(soundFile("effect", effect.prompt, effect.seconds));
    const { data: body, sha256 } = pack("sound", files);
    await modal.putBundle(sha256, body);
    return sha256;
  });
  const mix = await run.job("mix", async () => ({ kind: "mix", bundle, input: { duration: seconds } }), "Mixing the sound");
  const checks = checksOf(mix.result), wrong = failing(checks);
  Object.assign(data, { checks, problems: wrong.map(told) });
  await run.save();
  if (!wrong.length) return run.next("render");
  if (turn < SOUND_ROUNDS) return run.next("sound", { turn: turn + 1, before: { checks } });
  throw new Fail(`After ${SOUND_ROUNDS} rounds the sound still has open problems.`, "checks");
}

const soundFile = (kind: string, prompt: string, seconds: number) => `sound/${kind}-${pack("x", { x: JSON.stringify([prompt, seconds]) }).sha256.slice(0, 24)}.mp3`;
const toSound = (answer: ReturnType<typeof soundAnswer.parse>): Sound => ({ ...answer, cues: answer.cues.map(({ seconds, ...cue }) => ({ ...cue, ...(seconds === null ? {} : { seconds }) })) });
const forMixer = ({ music: { startAt, dips }, cues }: Sound) => ({ music: { startAt, dips }, cues: cues.map(({ prompt: _, ...cue }) => cue) });

/* 6. Drawing the whole film */

async function draw(run: Run) {
  const quality = await run.once("quality", async () => (await getSettings()).quality);
  const picture = await earlier(run, "animate"), old = await earlier(run, "render");
  // After a change of the sound alone the drawn film is still right.
  const reuse = old?.fresh && old.data.done?.picture === picture!.round && old.data.done?.quality === quality ? old.data.done?.render : undefined;
  if (reuse) await run.once("render", async () => reuse);
  if (!run.data.done?.render) {
    const bundle = await run.once("bundle", async () => {
      const { data, sha256 } = await codex.bundle(run.id);
      await modal.putBundle(sha256, data);
      return sha256;
    });
    const open = (run.data.open ??= {});
    if (!open.render) { open.render = { on: "render", id: randomUUID() }; await run.save(); }
    const { id } = open.render;
    let [row] = await db.select().from(render).where(eq(render.id, id));
    if (!row) {
      const made = await createEpisodeRender({ id, videoId: run.id, bundle, frames: Math.round(run.video.seconds! * FPS), quality, by: run.video.createdBy });
      if (made && "error" in made) throw new Pause(made.error);
      await wake(id).catch(() => {});
      [row] = await db.select().from(render).where(eq(render.id, id));
    }
    if (!row || row.state === "failed" || row.state === "cancelled") throw new Fail(row?.error ?? "The render was cancelled.");
    if (row.state !== "done") {
      await run.say(row.frames ? `${row.frames} of ${row.totalFrames} pictures` : "Starting machines to draw the film");
      throw new Wait(5);
    }
    delete open.render;
    await run.once("render", async () => id);
  }
  await run.once("picture", async () => picture!.round);
  await run.next("finish");
}

/* 7. Putting picture and sound together */

async function finish(run: Run) {
  const [drawn, mixed] = [await earlier(run, "render"), await earlier(run, "sound")];
  const seconds = run.video.seconds!, wanted = run.video.script?.publish.thumbnailTime ?? seconds * 0.6;
  const job = await run.job("finish", async () => ({ kind: "finish", input: {
    render: drawn!.data.done!.render, mix: (mixed!.data.done!.mix as JobResult).id, thumbnailTime: Math.min(seconds - 0.2, Math.max(0, wanted)),
  } }), "Joining picture and sound");
  await run.once("files", async () => {
    await run.collect(job, "final.mp4", "final.mp4", "final");
    await run.collect(job, "thumbnail.jpg", "thumbnail.jpg", "thumbnail");
  });
  const checks = checksOf(job.result);
  await run.ask("final", { checks, problems: failing(checks).map(told) });
}

export const STEP: Record<StepName, (run: Run) => Promise<void>> = {
  script, voice, scenes: (run) => film(run, "scenes"), animate: (run) => film(run, "animate"), sound, render: draw, finish,
};
