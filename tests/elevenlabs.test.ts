import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { storeConnection } from "../server/connections.ts";
import { db } from "../server/db/index.ts";
import { creditCost, elevenlabs, ElevenLabsError, isSampleUrl, reserveFor, voiceSample } from "../server/elevenlabs.ts";
import { ELEVENLABS_PORT } from "./env.ts";
import { FakeElevenLabs, GOOD_KEY, mp3 } from "./fake-elevenlabs.ts";

const fake = new FakeElevenLabs();
beforeAll(() => fake.listen(ELEVENLABS_PORT));
afterAll(() => fake.close());
beforeEach(async () => {
  fake.reset();
  await db.execute(sql`truncate connection cascade`);
  await storeConnection("elevenlabs", { apiKey: GOOD_KEY }, {}, null as never);
});
const george = "JBFqnCBsd6RMkjVDRZzb";
const failed = (call: Promise<unknown>) => call.then(() => { throw new Error("should have failed"); }, (error: ElevenLabsError) => { expect(error).toBeInstanceOf(ElevenLabsError); return error; });

test("the account shows plan, credits and licence, and costs nothing", async () => {
  expect(await elevenlabs.account()).toEqual({ plan: "creator", commercial: true, creditsLeft: 120_000, creditsTotal: 121_000 });
  fake.tier = "free";
  expect((await elevenlabs.account(GOOD_KEY)).commercial).toBe(false);
  expect(fake.paid).toEqual([]);
});

test("one take of plain text comes back with sound, a time for every character and its credits", async () => {
  const text = "In 1916, a dog was put on trial.", take = await elevenlabs.speak({ voiceId: george, text, seed: 7 });
  expect(take.audio.equals(mp3("speech"))).toBe(true);
  expect(take.alignment.characters.join("")).toBe(text);
  expect(take.credits).toBe(text.length);
  expect(fake.paid).toEqual([{ kind: "speech", body: { text, model_id: "eleven_v4", language_code: "en", seed: 7 } }]);
});

test("music is instrumental, lengths stay in range, and current models are named", async () => {
  expect((await elevenlabs.music({ prompt: "Slow strings", seconds: 60 })).credits).toBe(900);
  expect((await elevenlabs.effect({ prompt: "Door slam", seconds: 0.1 })).credits).toBe(20);
  expect(fake.paid.map((p) => p.body)).toEqual([
    { prompt: "Slow strings", music_length_ms: 60_000, model_id: "music_v2_5", force_instrumental: true },
    { text: "Door slam", duration_seconds: 0.5, model_id: "eleven_text_to_sound_v3" },
  ]);
});

test.each([
  ["bad-key", "key", true, true], ["no-permission", "permission", true, true], ["no-credits", "credits", true, true], ["no-plan", "plan", true, true],
  ["busy", "busy", false, true], ["broken", "service", false, false], ["hang-up", "service", false, false], ["silent", "service", false, false],
] as const)("a paid call that meets '%s' is made once and says whether it may be repeated", async (mode, problem, refused, unpaid) => {
  fake.mode = mode;
  const error = await failed(elevenlabs.music({ prompt: "Slow strings", seconds: 10 }));
  expect({ problem: error.problem, refused: error.refused, unpaid: error.unpaid }).toEqual({ problem, refused, unpaid });
  expect(fake.paid).toHaveLength(1);
  // Whenever money was taken, the error must not claim otherwise.
  if (fake.charged) expect(error.unpaid).toBe(false);
  expect(error.message).not.toContain(GOOD_KEY);
});

test("a call that never left is unpaid; an unknown voice is refused", async () => {
  expect(await failed(elevenlabs.speak({ voiceId: "unknownvoice12345678", text: "Hello" }))).toMatchObject({ problem: "voice", refused: true });
  expect(await failed(elevenlabs.speak({ voiceId: "../v1/user", text: "Hello" }))).toMatchObject({ problem: "voice", refused: true });
  await fake.close();
  try { expect(await failed(elevenlabs.effect({ prompt: "Door", seconds: 1 }))).toMatchObject({ problem: "unreachable", refused: false, unpaid: true }); }
  finally { await fake.listen(ELEVENLABS_PORT); }
});

test("a call without an answer in time counts as possibly paid", async () => {
  const timeout = AbortSignal.timeout.bind(AbortSignal), short = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => timeout(150));
  fake.delay = 600;
  try { expect(await failed(elevenlabs.effect({ prompt: "Door", seconds: 1 }))).toMatchObject({ problem: "service", refused: false, unpaid: false }); }
  finally { short.mockRestore(); }
  expect(fake.paid).toHaveLength(1);
});

test("reservations always cover the listed use", () => {
  const text = "x".repeat(900);
  expect(reserveFor({ kind: "speech", text })).toBe(360_000);
  expect(reserveFor({ kind: "speech", text })).toBeGreaterThanOrEqual(creditCost(900));
  expect(reserveFor({ kind: "music", seconds: 60 })).toBe(360_000);
  expect(reserveFor({ kind: "effect", seconds: 5 })).toBe(80_000);
});

test("voices are found in the account, and suggested ones in the library", async () => {
  expect((await elevenlabs.voices("british")).map((v) => v.name)).toEqual(["George"]);
  expect(await elevenlabs.voice("6WwXjDDEMyNmFG95zycZ")).toBeNull();
  const eldrin = await elevenlabs.voice("6WwXjDDEMyNmFG95zycZ", "Eldrin");
  expect(eldrin).toMatchObject({ name: "Eldrin - Crisp British Baritone", about: "british, male, calm" });
  expect((await voiceSample(eldrin!))!.equals(mp3("speech"))).toBe(true);
});

test("samples come only from ElevenLabs", async () => {
  expect(isSampleUrl("https://storage.googleapis.com/eleven-public-prod/premade/a.mp3")).toBe(true);
  expect(isSampleUrl("https://api.us.elevenlabs.io/v1/voices/a/previews/audio?payload=x")).toBe(true);
  for (const url of ["http://storage.googleapis.com/eleven-public-prod/a.mp3", "https://storage.googleapis.com/other/a.mp3", "https://storage.googleapis.com/eleven-public-prod/../other/a.mp3", "https://elevenlabs.io.evil.example/a", "https://evilelevenlabs.io/a", "https://api.elevenlabs.io:8443/a", "http://169.254.169.254/", "file:///etc/passwd", "nonsense"]) {
    expect(isSampleUrl(url), url).toBe(false);
    expect(await voiceSample({ id: "x", name: "x", about: "", previewUrl: url })).toBeNull();
  }
});
