import { z } from "zod";
import { secretFor } from "./connections.ts";
import { env } from "./env.ts";

// Checked against https://elevenlabs.io/docs and https://elevenlabs.io/pricing on 2026-12-23.
const SPEECH_MODEL = "eleven_v4", MUSIC_MODEL = "music_v2_5", EFFECT_MODEL = "eleven_text_to_sound_v3";

/**
 * Self-serve plans take credits at a rate that depends on the plan. The dearest published rate is Starter: $6 for 30,000 credits,
 * so $0.20 per 1,000. Every plan is counted at that rate, so the spending page can show a little too much but never too little.
 */
const MICROS_PER_CREDIT = 200;
/** Listed use: one credit per character of speech, about 900 per minute of music and 40 per second of a sound effect. */
const CREDITS = { character: 1, musicSecond: 15, effectSecond: 40 };
/** Reservations are twice the listed use, because some shared voices cost more than the listed rate. */
const MARGIN = 2;
const MUSIC_SECONDS = [3, 600] as const, EFFECT_SECONDS = [0.5, 30] as const;
const clamp = (value: number, [low, high]: readonly [number, number]) => Math.min(high, Math.max(low, value));

export type Use = { kind: "speech"; text: string } | { kind: "music"; seconds: number } | { kind: "effect"; seconds: number };
const listedCredits = (use: Use) => Math.ceil(
  use.kind === "speech" ? use.text.length * CREDITS.character
    : use.kind === "music" ? clamp(use.seconds, MUSIC_SECONDS) * CREDITS.musicSecond
      : clamp(use.seconds, EFFECT_SECONDS) * CREDITS.effectSecond);
/** Millionths of a dollar. Settle with `creditCost(result.credits)`. */
export const creditCost = (credits: number) => Math.ceil(credits * MICROS_PER_CREDIT);
export const reserveFor = (use: Use) => creditCost(listedCredits(use) * MARGIN);

export type Problem = "key" | "permission" | "plan" | "credits" | "busy" | "unreachable" | "voice" | "request" | "service";

export class ElevenLabsError extends Error {
  constructor(message: string, readonly problem: Problem, readonly status = 0) { super(message); }
  /** The service answered and did nothing. Repeating the call cannot help until something changes, and nothing was paid. */
  get refused() { return this.status >= 400 && this.status < 500 && this.status !== 408 && this.status !== 429; }
  /** Nothing was paid, so the same call may be made again later. False when the service may have accepted it. */
  get unpaid() { return this.refused || this.problem === "busy" || this.problem === "unreachable"; }
}

const errorBody = z.object({ detail: z.union([z.string(), z.object({ code: z.string().nullish(), status: z.string().nullish(), message: z.string().nullish() })]) });

async function failure(response: Response, key: string) {
  const parsed = errorBody.safeParse(await response.json().catch(() => null));
  const detail = !parsed.success ? {} : typeof parsed.data.detail === "string" ? { message: parsed.data.detail } : parsed.data.detail;
  const status = response.status, code = `${detail.code ?? ""} ${detail.status ?? ""}`;
  const make = (message: string, problem: Problem) => new ElevenLabsError(message, problem, status);
  if (status === 429) return make("ElevenLabs is busy with other requests.", "busy");
  if (status === 408 || status >= 500) return make(`ElevenLabs had a problem (error ${status}).`, "service");
  if (/quota|insufficient|credit/.test(code) || (status === 402 && !/plan|subscription|upgrade/.test(code))) return make("The ElevenLabs account has too few credits left.", "credits");
  if (status === 402 || /plan|subscription|upgrade|free_users/.test(code)) return make("Your ElevenLabs plan does not include this. Music and library voices need a paid plan.", "plan");
  if (/missing_permission/.test(code)) {
    const missing = /permission\s+([a-z_]+)/.exec(detail.message ?? "")?.[1];
    return make(`The ElevenLabs key lacks a permission${missing ? `: ${missing}` : ""}.`, "permission");
  }
  if (status === 401) return make("ElevenLabs does not accept this key.", "key");
  if (status === 403) return make("ElevenLabs does not allow this for your key or plan.", "permission");
  if (/voice/.test(code)) return make("ElevenLabs no longer offers this voice. Choose another one in Settings.", "voice");
  const message = detail.message?.replaceAll(key, "…").slice(0, 300);
  return make(message ? `ElevenLabs refused the request: ${message}` : `ElevenLabs refused the request (error ${status}).`, "request");
}

/** Codes for a connection that never opened, so nothing can have been accepted. */
const NEVER_SENT = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_CONNECT_TIMEOUT"]);

/** One request, never repeated here: a paid call may have been accepted even when no answer arrives. */
async function call(path: string, { body, key, seconds = 20 }: { body?: unknown; key?: string; seconds?: number } = {}) {
  key ??= (await secretFor("elevenlabs"))?.apiKey;
  if (!key) throw new ElevenLabsError("ElevenLabs is not connected.", "key", 401);
  let response: Response;
  try {
    response = await fetch(env.ELEVENLABS_URL.replace(/\/$/, "") + path, {
      method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(seconds * 1000),
      headers: { "xi-api-key": key, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    const code = ((error as Error).cause as { code?: string } | undefined)?.code ?? "";
    throw NEVER_SENT.has(code) || !body ? new ElevenLabsError("ElevenLabs cannot be reached.", "unreachable") : new ElevenLabsError("ElevenLabs did not answer in time.", "service");
  }
  if (!response.ok) throw await failure(response, key);
  return response;
}

async function read<T>(response: Response, shape: z.ZodType<T>) {
  const parsed = shape.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new ElevenLabsError("ElevenLabs sent an answer the app does not understand.", "service");
  return parsed.data;
}

function used(response: Response, use: Use) {
  const credits = Number(response.headers.get("character-cost") ?? NaN);
  return Number.isFinite(credits) && credits >= 0 ? credits : listedCredits(use);
}

async function sound(response: Response) {
  const audio = Buffer.from(await response.arrayBuffer().catch(() => new ArrayBuffer(0)));
  if (!audio.length) throw new ElevenLabsError("ElevenLabs sent no sound.", "service");
  return audio;
}

const subscription = z.object({ tier: z.string(), character_count: z.number(), character_limit: z.number() });
const voiceShape = z.object({
  voice_id: z.string(), name: z.string(), description: z.string().nullish(), preview_url: z.string().nullish(),
  labels: z.record(z.string(), z.string().nullable()).nullish(),
  accent: z.string().nullish(), gender: z.string().nullish(), descriptive: z.string().nullish(),
});
export type Voice = { id: string; name: string; about: string; previewUrl: string | null };
const toVoice = (v: z.infer<typeof voiceShape>): Voice => ({
  id: v.voice_id, name: v.name, previewUrl: v.preview_url ?? null,
  about: [v.labels?.accent ?? v.accent, v.labels?.gender ?? v.gender, v.labels?.descriptive ?? v.descriptive].filter(Boolean).join(", ").replaceAll("_", " "),
});

const times = z.array(z.number());
const alignment = z.object({ characters: z.array(z.string()), character_start_times_seconds: times, character_end_times_seconds: times })
  .refine((a) => a.characters.length > 0 && a.characters.length === a.character_start_times_seconds.length && a.characters.length === a.character_end_times_seconds.length);
/** When each character of the given text starts and ends, exactly as ElevenLabs sends it. */
export type Alignment = z.infer<typeof alignment>;

export const VOICE_ID = /^[A-Za-z0-9]{10,40}$/;

export const elevenlabs = {
  /** Costs nothing. Also proves that the key may read voices. */
  async account(key?: string) {
    const [plan] = await Promise.all([call("/v1/user/subscription", { key }).then((r) => read(r, subscription)), call("/v2/voices?page_size=1", { key })]);
    // The free plan excludes commercial use of speech and effects, and has no access to music through the API.
    return { plan: plan.tier, commercial: plan.tier !== "free", creditsLeft: Math.max(0, plan.character_limit - plan.character_count), creditsTotal: plan.character_limit };
  },

  /** Up to 100 voices of the account. */
  async voices(search = ""): Promise<Voice[]> {
    const query = new URLSearchParams({ page_size: "100", sort: "name", sort_direction: "asc", ...(search ? { search } : {}) });
    return (await read(await call(`/v2/voices?${query}`), z.object({ voices: z.array(voiceShape) }))).voices.map(toVoice);
  },

  /** One voice of the account, or of the public library when `name` is given. */
  async voice(id: string, name?: string): Promise<Voice | null> {
    if (!VOICE_ID.test(id)) return null;
    const list = z.object({ voices: z.array(voiceShape) });
    const mine = (await read(await call(`/v2/voices?${new URLSearchParams({ voice_ids: id })}`), list)).voices.find((v) => v.voice_id === id);
    if (mine || !name) return mine ? toVoice(mine) : null;
    const shared = (await read(await call(`/v1/shared-voices?${new URLSearchParams({ search: name, page_size: "100" })}`), list)).voices.find((v) => v.voice_id === id);
    return shared ? toVoice(shared) : null;
  },

  /** One take of the whole text. Text in square brackets would be read as an acting direction, so send plain text. */
  async speak({ voiceId, text, seed }: { voiceId: string; text: string; seed?: number }) {
    if (!VOICE_ID.test(voiceId)) throw new ElevenLabsError("Choose a narrator in Settings.", "voice", 400);
    const response = await call(`/v1/text-to-speech/${voiceId}/with-timestamps?output_format=mp3_44100_128`, { seconds: 280, body: { text, model_id: SPEECH_MODEL, language_code: "en", seed } });
    const answer = await read(response, z.object({ audio_base64: z.string().min(1), alignment }));
    return { audio: Buffer.from(answer.audio_base64, "base64"), alignment: answer.alignment, credits: used(response, { kind: "speech", text }) };
  },

  /** Instrumental only. Needs a paid plan. Prompts must not name artists, songs, albums or labels (ElevenLabs Music Terms 2.1). */
  async music({ prompt, seconds }: { prompt: string; seconds: number }) {
    const length = clamp(seconds, MUSIC_SECONDS);
    const response = await call("/v1/music?output_format=auto", { seconds: 280, body: { prompt: prompt.slice(0, 4100), music_length_ms: Math.round(length * 1000), model_id: MUSIC_MODEL, force_instrumental: true } });
    return { audio: await sound(response), credits: used(response, { kind: "music", seconds }) };
  },

  async effect({ prompt, seconds }: { prompt: string; seconds: number }) {
    const response = await call("/v1/sound-generation?output_format=mp3_44100_128", { seconds: 120, body: { text: prompt, duration_seconds: clamp(seconds, EFFECT_SECONDS), model_id: EFFECT_MODEL } });
    return { audio: await sound(response), credits: used(response, { kind: "effect", seconds }) };
  },
};

const SAMPLE_LIMIT = 5 * 1024 * 1024;

/** The spoken sample of a voice. Only from ElevenLabs' own addresses, without the key, so this can never fetch anything else. */
export async function voiceSample(voice: Voice): Promise<Buffer | null> {
  if (!voice.previewUrl || !isSampleUrl(voice.previewUrl)) return null;
  const response = await fetch(voice.previewUrl, { redirect: "error", signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!response?.ok || !response.body || !/^(audio\/|application\/octet-stream)/.test(response.headers.get("content-type") ?? "")) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      if ((size += chunk.length) > SAMPLE_LIMIT) return null;
      chunks.push(chunk);
    }
  } catch { return null; }
  return Buffer.concat(chunks);
}

export function isSampleUrl(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { return false; }
  if (url.origin === new URL(env.ELEVENLABS_URL).origin) return true;
  if (url.protocol !== "https:" || url.port || url.username) return false;
  return url.hostname.endsWith(".elevenlabs.io") || (url.hostname === "storage.googleapis.com" && url.pathname.startsWith("/eleven-public-prod/"));
}
