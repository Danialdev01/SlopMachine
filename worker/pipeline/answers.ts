import { z } from "zod";
import type { Script, Sound } from "../../server/types.ts";
import { PLAIN } from "../../server/videos.ts";

/* What Codex must answer. The shapes stay loose, because our own checks below give clearer corrections. */

const publish = z.strictObject({ titles: z.array(z.string()), description: z.string(), tags: z.array(z.string()) });
export const scriptAnswer = z.strictObject({
  title: z.string(),
  lines: z.array(z.strictObject({ text: z.string() })),
  world: z.string(),
  cast: z.array(z.string()),
  plan: z.string(),
  facts: z.array(z.strictObject({ claim: z.string(), sources: z.array(z.strictObject({ title: z.string(), url: z.string() })) })),
  publish,
});
export const filmAnswer = z.strictObject({ summary: z.string(), stills: z.array(z.number()), done: z.boolean(), problems: z.array(z.string()), thumbnailTime: z.number().nullable() });
export const soundAnswer = z.strictObject({
  music: z.strictObject({ prompt: z.string(), startAt: z.number(), dips: z.array(z.strictObject({ word: z.number(), seconds: z.number() })) }),
  cues: z.array(z.strictObject({ file: z.string(), prompt: z.string(), word: z.number(), kind: z.enum(["hit", "whoosh", "bed"]), db: z.number(), seconds: z.number().nullable() })),
});
export type FilmAnswer = z.infer<typeof filmAnswer>;

export function jsonSchema(shape: z.ZodType) {
  const { $schema: _, ...schema } = z.toJSONSchema(shape);
  return schema as Record<string, unknown>;
}

const wordsOf = (text: string) => text.trim().split(/\s+/).filter(Boolean);
export const WORDS = { min: 172, max: 250 }; // 45 to 60 seconds at 230 to 250 words a minute

/** Problems with a script, written so that both Codex and an admin can act on them. */
export function checkScript(script: Script, known: { worlds: Set<string>; cast: Set<string> }): string[] {
  const problems: string[] = [], texts = script.lines.map((line) => line.text);
  const all = wordsOf(texts.join(" ")), first = texts[0] ?? "";
  if (!script.title.trim() || script.title.length > 100) problems.push("The title must have 1 to 100 characters.");
  if (all.length < WORDS.min || all.length > WORDS.max) problems.push(`The script has ${all.length} words. It needs ${WORDS.min} to ${WORDS.max}, which is 45 to 60 seconds.`);
  if (texts.length < 6 || texts.length > 30) problems.push(`The script has ${texts.length} lines. Use one sentence per line, 6 to 30 lines.`);
  texts.forEach((text, i) => {
    if (!text.trim()) problems.push(`Line ${i + 1} is empty.`);
    if (!PLAIN.test(text)) problems.push(`Line ${i + 1} has brackets or other marks. Use plain spoken text.`);
    if (wordsOf(text).length > 32) problems.push(`Line ${i + 1} is too long to say and show at once. Split it.`);
    if (/\b\d{3,}\b/.test(text)) problems.push(`Line ${i + 1} has a number in digits. Write it the way it is spoken.`);
  });
  if (/\?\s*$/.test(first) || /^(did you know|in\b|imagine\b|look at\b|\d)/i.test(first.trim())) problems.push("The first line is a weak hook. Open with a person who does something strange with a thing we can see.");
  if (wordsOf(first).length > 22) problems.push("The first line is too long for a hook. Keep it under 22 words.");
  const last = texts.at(-1) ?? "";
  if (/\?\s*$/.test(last) || /\b(subscribe|follow (me|us)|like and|comment below)\b/i.test(last)) problems.push("The last line must be the payoff, not a question or a request to the viewer.");
  if (wordsOf(last).length > 24) problems.push("The payoff is too long. End within five seconds of the reveal.");
  if (!known.worlds.has(script.world)) problems.push(`The world "${script.world}" is not in the pack's catalog of places. Use an id from the first column.`);
  if (!script.cast.length || script.cast.length > 4) problems.push("Use one to four characters.");
  for (const name of script.cast) if (!known.cast.has(name)) problems.push(`The character "${name}" is not in the pack's cast files. Use the exact key.`);
  if (script.plan.trim().length < 80) problems.push("The plan is too short. Say what we see on each line.");
  if (script.facts.length < 2) problems.push("List every claim that the story stands on, at least two.");
  script.facts.forEach((fact, i) => {
    const hosts = fact.sources.map(({ url }) => host(url));
    if (!fact.claim.trim()) problems.push(`Fact ${i + 1} has no claim.`);
    if (hosts.includes(null)) problems.push(`Fact ${i + 1} has a source without a full https address.`);
    if (new Set(hosts.filter(Boolean)).size < 2) problems.push(`Fact ${i + 1} needs two sources from different websites.`);
  });
  const { titles, description, tags } = script.publish;
  if (titles.length < 3 || titles.some((title) => !title.trim() || title.length > 100)) problems.push("Give three titles of up to 100 characters.");
  if (!description.trim() || description.length > 4000) problems.push("The description must have 1 to 4,000 characters.");
  if (tags.length < 3 || tags.join(",").length > 450) problems.push("Give at least three tags, together under 450 characters.");
  return problems;
}

/** The website's own name, so www.example.org and en.example.org count as one source. Null when it is not a public https address. */
export function host(url: string) {
  try {
    const { protocol, hostname, username } = new URL(url);
    if (protocol !== "https:" || username || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(hostname)) return null;
    const parts = hostname.toLowerCase().split(".");
    return parts.slice(/^(co|com|org|ac|gov|net|edu)$/.test(parts.at(-2)!) && parts.at(-1)!.length === 2 ? -3 : -2).join(".");
  } catch { return null; }
}

/** The mixer wants at least 0.4 sounds a second and refuses a recording that comes twice. Each one costs a few cents. */
export const EFFECTS = { max: 36, perSecond: 0.45 };
export function checkSound(sound: Sound, words: number, seconds: number): string[] {
  const problems: string[] = [], place = (word: number) => Number.isInteger(word) && word >= 0 && word < words;
  if (!sound.music.prompt.trim() || sound.music.prompt.length > 1500) problems.push("The music needs a description of up to 1,500 characters.");
  if (!(sound.music.startAt >= 0 && sound.music.startAt < 30)) problems.push("music.startAt must be 0 to 30 seconds.");
  if (sound.music.dips.some((dip) => !place(dip.word) || !(dip.seconds > 0 && dip.seconds <= 5))) problems.push(`Each music dip needs a word from 0 to ${words - 1} and up to 5 seconds.`);
  const least = Math.ceil(seconds * EFFECTS.perSecond), files = new Set<string>(), prompts = new Set<string>();
  if (sound.cues.length < least || sound.cues.length > EFFECTS.max) problems.push(`The plan has ${sound.cues.length} sounds. It needs ${least} to ${EFFECTS.max}.`);
  if (!sound.cues.some((cue) => cue.word < words * 0.09)) problems.push("The first five seconds need at least one sound.");
  sound.cues.forEach((cue, i) => {
    const name = `Sound ${i + 1}`;
    if (!/^[a-z0-9][a-z0-9_-]{0,40}\.mp3$/.test(cue.file)) problems.push(`${name}: the file must look like door-slam.mp3.`);
    if (!cue.prompt.trim() || cue.prompt.length > 400) problems.push(`${name}: describe it in up to 400 characters.`);
    if (!place(cue.word)) problems.push(`${name}: the word must be a number from 0 to ${words - 1}.`);
    if (!(cue.db >= -40 && cue.db <= 0)) problems.push(`${name}: db must be between -40 and 0.`);
    if (cue.seconds !== undefined && !(cue.seconds >= 0.5 && cue.seconds <= Math.min(22, seconds))) problems.push(`${name}: seconds must be 0.5 to 22.`);
    if (files.has(cue.file) || prompts.has(cue.prompt)) problems.push(`${name}: every sound needs its own file and its own description.`);
    files.add(cue.file); prompts.add(cue.prompt);
  });
  return problems;
}
